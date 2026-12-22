import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } from "jose";
import { createAccessVerifier } from "../server/access.js";

test("Access requires signed application token for exactly the two allowed accounts", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = {
    ...(await exportJWK(publicKey)),
    kid: "test",
    alg: "RS256",
    use: "sig",
  };
  const issuer = "https://test.cloudflareaccess.com",
    audience = "parcel-app";
  const verify = createAccessVerifier({
    issuer,
    audience,
    emails: ["owner@example.com", "wife@example.com"],
    keySet: createLocalJWKSet({ keys: [jwk] }),
  });
  const token = (changes = {}, key = privateKey) =>
    new SignJWT({
      sub: "user-123",
      email: "owner@example.com",
      type: "app",
      iss: issuer,
      aud: [audience],
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      ...changes,
    })
      .setProtectedHeader({ alg: "RS256", kid: "test" })
      .sign(key);
  assert.equal((await verify(await token())).email, "owner@example.com");
  assert.equal(
    (await verify(await token({ email: "wife@example.com" }))).email,
    "wife@example.com",
  );
  for (const changes of [
    { email: "other@example.com" },
    { aud: ["other-app"] },
    { iss: "https://evil.example" },
    { exp: 1 },
    { type: "service" },
    { sub: "" },
    { iat: undefined },
    { email: undefined },
    { nbf: Math.floor(Date.now() / 1000) + 1000 },
  ])
    assert.equal(await verify(await token(changes)), null);
  const other = await generateKeyPair("RS256");
  assert.equal(await verify(await token({}, other.privateKey)), null);
  for (const value of [
    undefined,
    "owner@example.com",
    "a.b.c",
    "x".repeat(17000),
  ])
    assert.equal(await verify(value), null);
  assert.throws(() => createAccessVerifier({ issuer, audience, emails: [] }));
});
