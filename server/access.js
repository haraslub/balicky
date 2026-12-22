import { createRemoteJWKSet, jwtVerify } from "jose";

export function createAccessVerifier({ issuer, audience, emails, keySet }) {
  if (
    !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(issuer || "") ||
    !audience ||
    !emails?.length
  )
    throw new Error(
      "Cloudflare Access requires a fixed issuer, audience and email allowlist",
    );
  const allowed = new Set(emails.map((email) => email.trim().toLowerCase()));
  const keys =
    keySet ||
    createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`), {
      timeoutDuration: 5000,
      cooldownDuration: 30000,
    });
  return async (token) => {
    if (typeof token !== "string" || token.length > 16384) return null;
    try {
      const { payload } = await jwtVerify(token, keys, {
        algorithms: ["RS256"],
        issuer,
        audience,
        requiredClaims: ["exp", "iat", "sub", "email", "aud", "iss"],
        clockTolerance: 30,
      });
      if (
        typeof payload.sub !== "string" ||
        !payload.sub ||
        typeof payload.email !== "string" ||
        !allowed.has(payload.email.toLowerCase()) ||
        (payload.type && payload.type !== "app")
      )
        return null;
      return { subject: payload.sub, email: payload.email.toLowerCase() };
    } catch {
      return null;
    }
  };
}
