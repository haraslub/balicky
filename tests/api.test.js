import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, stat, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { randomBytes } from "node:crypto";
test("private API: bootstrap, login, CSRF rejection, persistent configuration and logout", async (t) => {
  const socket = createServer();
  await new Promise((resolve) => socket.listen(0, "127.0.0.1", resolve));
  const port = socket.address().port;
  await new Promise((resolve) => socket.close(resolve));
  const dir = await mkdtemp(join(tmpdir(), "parcel-inbox-test-")),
    origin = `http://localhost:${port}`;
  const child = spawn(process.execPath, ["server/index.js"], {
    env: {
      ...process.env,
      NODE_ENV: "production",
      DATA_DIR: dir,
      PORT: String(port),
      APP_ORIGIN: origin,
    },
    stdio: "pipe",
  });
  t.after(async () => {
    child.kill("SIGTERM");
    await new Promise((resolve) => child.once("exit", resolve));
    await rm(dir, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Server did not start")),
      10000,
    );
    child.stdout.on("data", (data) => {
      if (data.toString().includes("Balíčky:")) {
        clearTimeout(timeout);
        resolve();
      }
    });
    child.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`Server exited ${code}`));
    });
  });
  const request = (path, options = {}) =>
    fetch(`http://127.0.0.1:${port}/api${path}`, options);
  assert.equal((await request("/parcels")).status, 401);
  const password = randomBytes(18).toString("hex");
  assert.equal(
    (
      await request("/setup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      })
    ).status,
    403,
  );
  const setup = await request("/setup", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ password }),
  });
  assert.equal(setup.status, 200);
  const cookie = setup.headers.get("set-cookie").split(";")[0];
  assert.match(setup.headers.get("set-cookie"), /HttpOnly/);
  assert.equal(
    (
      await request("/setup", {
        method: "POST",
        headers: { "content-type": "application/json", origin },
        body: JSON.stringify({ password }),
      })
    ).status,
    409,
  );
  const parcels = await request("/parcels", { headers: { cookie } });
  assert.equal(parcels.status, 200);
  assert.deepEqual((await parcels.json()).parcels, []);
  const config = await (
    await request("/settings", { headers: { cookie } })
  ).json();
  assert.equal(config.mailbox, null);
  assert.ok(!JSON.stringify(config).includes(password));
  assert.ok(!("privateKey" in config));
  assert.equal((await stat(join(dir, "config.json"))).mode & 0o777, 0o600);
  const path = join(dir, "config.json");
  const saved = JSON.parse(await readFile(path, "utf8"));
  await writeFile(
    path,
    JSON.stringify({
      ...saved,
      agentmail: { apiKey: "private-test-key", inboxId: "test@example.test" },
    }),
  );
  const publicSettings = await (
    await request("/settings", { headers: { cookie } })
  ).text();
  assert.ok(publicSettings.includes("test@example.test"));
  assert.ok(!publicSettings.includes("private-test-key"));
  assert.equal(
    (
      await request("/agentmail", {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: "{}",
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request("/agentmail", {
        method: "POST",
        headers: { origin, "content-type": "application/json", cookie },
        body: JSON.stringify({ apiKey: 123, inboxId: 123 }),
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request("/agentmail", {
        method: "DELETE",
        headers: { origin, cookie },
      })
    ).status,
    200,
  );
  assert.equal(JSON.parse(await readFile(path, "utf8")).agentmail, null);
  assert.equal(
    (
      await request("/push/test", {
        method: "POST",
        headers: { origin, "content-type": "application/json", cookie },
        body: JSON.stringify({
          endpoint: "https://example.test/not-registered",
        }),
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request("/push/test", {
        method: "POST",
        headers: {
          origin: "https://wrong.test",
          "content-type": "application/json",
          cookie,
        },
        body: "{}",
      })
    ).status,
    403,
  );
  const wrongOrigin = await request("/push/subscribe", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://attacker.test",
      cookie,
    },
    body: "{}",
  });
  assert.equal(wrongOrigin.status, 403);
  const logout = await request("/logout", {
    method: "POST",
    headers: { origin, cookie },
  });
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/);
  const login = await request("/login", {
    method: "POST",
    headers: { "content-type": "application/json", origin },
    body: JSON.stringify({ password }),
  });
  assert.equal(login.status, 200);
});
