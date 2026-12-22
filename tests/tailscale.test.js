import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { request } from "node:http";
import { createServer } from "node:net";

test("Cloudflare mode preserves private Tailscale access and rejects TCP identity spoofing", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "parcel-ts-"));
  const socketPath = join(dir, "http.sock");
  const listener = createServer();
  await new Promise((r) => listener.listen(0, "127.0.0.1", r));
  const port = listener.address().port;
  await new Promise((r) => listener.close(r));
  const child = spawn(process.execPath, ["server/index.js"], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      DATA_DIR: dir,
      PORT: String(port),
      HTTP_SOCKET: socketPath,
      ACCESS_ISSUER: "https://test.cloudflareaccess.com",
      ACCESS_AUDIENCE: "test-audience",
      ACCESS_ALLOWED_EMAILS: "owner@example.com,wife@example.com",
      ACCESS_OWNER_EMAIL: "owner@example.com",
      TAILSCALE_ALLOWED_LOGINS: "owner@example.com",
      APP_ORIGIN: "https://parcel.test",
    },
    stdio: "pipe",
  });
  t.after(async () => {
    const exited = new Promise((r) => child.once("exit", r));
    child.kill();
    await exited;
    await rm(dir, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("startup timeout")), 10000);
    child.stdout.on("data", (d) => {
      if (d.toString().includes("Balíčky:")) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.once("exit", () => {
      clearTimeout(timer);
      reject(new Error("startup failed"));
    });
  });
  const call = (path, login, method = "GET", origin) =>
    new Promise((resolve, reject) => {
      const req = request(
        {
          socketPath,
          path: "/api" + path,
          method,
          headers: {
            ...(login ? { "tailscale-user-login": login } : {}),
            ...(origin ? { origin } : {}),
          },
        },
        (res) => {
          let body = "";
          res.on("data", (d) => (body += d));
          res.on("end", () =>
            resolve({ status: res.statusCode, body: JSON.parse(body) }),
          );
        },
      );
      req.on("error", reject);
      req.end();
    });
  assert.equal(
    (
      await fetch(`http://127.0.0.1:${port}/api/parcels`, {
        headers: { "tailscale-user-login": "owner@example.com" },
      })
    ).status,
    401,
  );
  for (const headers of [
    { "cf-access-authenticated-user-email": "owner@example.com" },
    { "cf-access-jwt-assertion": "fake.token.value" },
  ])
    assert.equal(
      (await fetch(`http://127.0.0.1:${port}/api/parcels`, { headers })).status,
      401,
    );
  assert.equal(
    (
      await fetch(`http://127.0.0.1:${port}/api/login`, {
        method: "POST",
        headers: {
          origin: "https://parcel.test",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password: "test-password-123" }),
      })
    ).status,
    403,
  );
  assert.equal((await call("/parcels")).status, 401);
  assert.equal((await call("/parcels", "other@example.com")).status, 401);
  assert.equal((await call("/parcels", "owner@example.com")).status, 200);
  assert.equal(
    (await call("/session", "owner@example.com")).body.setupRequired,
    false,
  );
  assert.equal(
    (await call("/setup", "owner@example.com", "POST", "https://parcel.test"))
      .status,
    403,
  );
  assert.equal(
    (await call("/sync", "owner@example.com", "POST", "https://evil.test"))
      .status,
    403,
  );
});
