import {createBackupWorker} from './backup.js';
import { registerParcelRoutes } from "./parcel-routes.js";
import express from "express";
import { createAccessVerifier } from "./access.js";
import { scopeForEmail, canViewParcel } from "./scope.js";
import { randomBytes, createHmac, timingSafeEqual } from "node:crypto";
import { join } from "node:path";
import { existsSync, chmodSync, unlinkSync } from "node:fs";
import { createServer } from "node:http";
import webpush from "web-push";
import { createStore } from "./store.js";
import {
  dataDir,
  readConfig,
  saveConfig,
  passwordHash,
  checkPassword,
} from "./config.js";
import { createMailWorker, testMailbox } from "./mail.js";
import {
  defaultReminderPreferences, reminderPreferenceKey, validReminderPreferences,
  createReminderWorker,
  validSubscription,
  subscriptionId,
} from "./reminders.js";
import {
  createAgentMailWorker,
  validateAgentMail,
  agentMailConnectionError,
} from "./agentmail.js";
import { demoParcels } from "./demo.js";

export async function createApp(dependencies = {}) {
  const port = Number(process.env.PORT || 4173),
    host = process.env.HOST || "127.0.0.1";
  const origin = process.env.APP_ORIGIN || `http://localhost:${port}`;
  const socketPath = process.env.HTTP_SOCKET;
  const allowedLogins = new Set(
    (process.env.TAILSCALE_ALLOWED_LOGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  const tailnetAuth = allowedLogins.size > 0;
  if (tailnetAuth && !socketPath)
    throw new Error("Tailscale authentication requires HTTP_SOCKET");
  const accessAuth = Boolean(
    process.env.ACCESS_ISSUER || process.env.ACCESS_AUDIENCE,
  );
  const verifyAccess = accessAuth
    ? createAccessVerifier({
        issuer: process.env.ACCESS_ISSUER,
        audience: process.env.ACCESS_AUDIENCE,
        emails: (process.env.ACCESS_ALLOWED_EMAILS || "")
          .split(",")
          .filter(Boolean),
      })
    : null;
  const externalAuth = tailnetAuth || accessAuth;
  const accessRequests = new WeakSet();
  const accessIdentities = new WeakMap();
  const ownerEmail = (process.env.ACCESS_OWNER_EMAIL || "").toLowerCase();
  if (
    accessAuth &&
    (!ownerEmail ||
      !process.env.ACCESS_ALLOWED_EMAILS?.toLowerCase()
        .split(",")
        .includes(ownerEmail))
  )
    throw new Error(
      "Cloudflare Access requires ACCESS_OWNER_EMAIL in its allowlist",
    );
  const acceptedOrigins = new Set([
    origin,
    ...(process.env.EXTRA_ORIGINS || "").split(",").filter(Boolean),
  ]);
  const trustedRequests = new WeakSet();
  const localSetupOrigin = ["localhost", "127.0.0.1", "[::1]"].includes(
    new URL(origin).hostname,
  );
  if (!readConfig().sessionSecret)
    saveConfig({ sessionSecret: randomBytes(32).toString("hex") });
  if (!readConfig().vapid) saveConfig({ vapid: webpush.generateVAPIDKeys() });
  const store =
    dependencies.store || createStore(join(dataDir, "parcels.sqlite"));
  const protect = createBackupWorker(store, readConfig, dataDir);
  const mail = createMailWorker(store, readConfig),
    remind = createReminderWorker(store, readConfig);
  const streams = new Set();
  let notifying = false;
  async function changed() {
    for (const response of streams) response.write("data: update\n\n");
    if (!notifying) {
      notifying = true;
      try {
        await remind();
      } finally {
        notifying = false;
      }
    }
  }
  const agentmail = createAgentMailWorker(store, readConfig, changed);
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set({
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "same-origin",
      "X-Frame-Options": "DENY",
      "Cache-Control": "no-store",
    });
    if (process.env.NODE_ENV === "production")
      res.set(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      );
    next();
  });
  app.use("/api", express.json({ limit: "32kb" }));
  app.use("/api", (req, res, next) => {
    if (
      ["POST", "PUT", "PATCH", "DELETE"].includes(req.method) &&
      !acceptedOrigins.has(req.headers.origin)
    )
      return res.status(403).json({ error: "Nepovolený původ požadavku." });
    next();
  });
  function signed(payload) {
    return createHmac("sha256", readConfig().sessionSecret)
      .update(payload)
      .digest("hex");
  }
  app.use("/api", async (req, _res, next) => {
    const identity =
      verifyAccess && req.path !== "/health"
        ? await verifyAccess(req.headers["cf-access-jwt-assertion"])
        : null;
    if (identity) {
      accessRequests.add(req);
      accessIdentities.set(req, identity);
    }
    next();
  });
  function viewer(req) {
    const email = accessIdentities.get(req)?.email;
    return scopeForEmail(email, ownerEmail, readConfig().family || []);
  }
  function visible(req, parcel) {
    return canViewParcel(viewer(req), parcel);
  }
  function ownerOnly(req, res, next) {
    if (!viewer(req).admin)
      return res.status(403).json({ error: "Tato akce je jen pro správce." });
    next();
  }
  function authenticated(req) {
    if (accessRequests.has(req)) return true;
    if (tailnetAuth)
      return (
        trustedRequests.has(req) &&
        allowedLogins.has(req.headers["tailscale-user-login"])
      );
    if (accessAuth) return false;
    const value = req.headers.cookie
      ?.split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith("parcel_session="))
      ?.slice(15);
    if (!value) return false;
    const [payload, signature] = value.split(".");
    if (!payload || !signature || !/^[a-f0-9]{64}$/.test(signature))
      return false;
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(signed(payload))))
      return false;
    try {
      return (
        JSON.parse(Buffer.from(payload, "base64url").toString()).expires >
        Date.now()
      );
    } catch {
      return false;
    }
  }
  function login(res) {
    const payload = Buffer.from(
      JSON.stringify({
        expires: Date.now() + 7 * 86400000,
        nonce: randomBytes(16).toString("hex"),
      }),
    ).toString("base64url");
    res.setHeader(
      "Set-Cookie",
      `parcel_session=${payload}.${signed(payload)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${origin.startsWith("https:") ? "; Secure" : ""}`,
    );
  }
  const attempts = new Map();
  app.get("/api/health", (_req, res) => res.json({ ok: true }));
  app.get("/api/session", (req, res) =>
    res.json({
      authenticated: authenticated(req),
      viewer: authenticated(req) ? viewer(req) : null,
      authMethod:
        accessAuth && !trustedRequests.has(req)
          ? "cloudflare"
          : tailnetAuth
            ? "tailscale"
            : "password",
      setupRequired: !externalAuth && !readConfig().passwordHash,
      setupAllowed:
        !externalAuth &&
        localSetupOrigin &&
        ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
          req.socket.remoteAddress,
        ),
    }),
  );
  app.get("/api/demo", (_req, res) => res.json({ parcels: demoParcels() }));
  app.post("/api/setup", (req, res) => {
    if (externalAuth)
      return res
        .status(403)
        .json({ error: "Přístup spravuje přihlašovací služba." });
    if (readConfig().passwordHash)
      return res.status(409).json({ error: "Aplikace je již nastavená." });
    if (
      !localSetupOrigin ||
      !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
        req.socket.remoteAddress,
      )
    )
      return res.status(403).json({
        error: "První nastavení proveďte místně před zveřejněním aplikace.",
      });
    const password = req.body?.password;
    if (
      typeof password !== "string" ||
      password.length < 12 ||
      password.length > 128
    )
      return res
        .status(400)
        .json({ error: "Zvolte heslo o délce 12 až 128 znaků." });
    saveConfig({ passwordHash: passwordHash(password) });
    login(res);
    res.json({ ok: true });
  });
  app.post("/api/login", (req, res) => {
    if (externalAuth)
      return res
        .status(403)
        .json({ error: "Přístup spravuje přihlašovací služba." });
    const ip = req.socket.remoteAddress,
      previous = attempts.get(ip) || { count: 0, until: Date.now() + 900000 };
    if (previous.until < Date.now()) {
      previous.count = 0;
      previous.until = Date.now() + 900000;
    }
    if (previous.count >= 10)
      return res
        .status(429)
        .json({ error: "Příliš mnoho pokusů. Zkuste to za 15 minut." });
    previous.count++;
    attempts.set(ip, previous);
    if (attempts.size > 1000)
      for (const [key, value] of attempts)
        if (value.until < Date.now()) attempts.delete(key);
    if (!checkPassword(req.body?.password, readConfig().passwordHash))
      return res.status(401).json({ error: "Nesprávné heslo." });
    attempts.delete(ip);
    login(res);
    res.json({ ok: true });
  });
  app.use("/api", (req, res, next) => {
    if (!authenticated(req))
      return res.status(401).json({ error: "Přihlaste se prosím." });
    next();
  });
  app.post("/api/logout", (_req, res) => {
    res.setHeader(
      "Set-Cookie",
      "parcel_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0",
    );
    res.json({ ok: true });
  });
  registerParcelRoutes(app, { store, visible, viewer, readConfig, changed });
  app.post("/api/family", ownerOnly, (req, res) => {
    const members = req.body?.members;
    if (
      !Array.isArray(members) ||
      members.length > 12 ||
      members.some(
        (m) =>
          typeof m.name !== "string" ||
          !m.name.trim() ||
          m.name.length > 40 ||
          !Array.isArray(m.emails) ||
          m.emails.length > 8 ||
          m.emails.some(
            (e) =>
              typeof e !== "string" ||
              e.length > 254 ||
              !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e),
          ),
      )
    )
      return res
        .status(400)
        .json({ error: "Zkontrolujte jména a e-mailové adresy." });
    if (
      new Set(members.map((m) => m.name.trim().toLowerCase())).size !==
      members.length
    )
      return res.status(400).json({ error: "Jména členů musí být odlišná." });
    saveConfig({
      family: members.map((m) => ({
        name: m.name.trim(),
        emails: m.emails.map((e) => e.toLowerCase()),
      })),
    });
    res.json({ ok: true });
  });
  app.get("/api/settings", (req, res) => {
    const config = readConfig();
    const scope = viewer(req);
    res.json({
      family: scope.admin
        ? config.family || []
        : (config.family || []).filter((m) => m.name === scope.owner),
      agentmail: config.agentmail
        ? { inboxId: config.agentmail.inboxId, ...agentmail.state() }
        : null,
      mailbox:
        scope.admin && config.mailbox
          ? { host: config.mailbox.host, user: config.mailbox.user }
          : null,
      lastSync: store.meta.get("lastSync"),
      mailWarning: store.meta.get("mailWarning"),
      dataProtection: scope.admin ? {config:config.dataProtection || {enabled:true,retentionDays:0},status:store.meta.get("backupStatus")} : null,
      importHealth: scope.admin ? {lastSuccessfulSync:store.meta.get("lastSuccessfulSync") || (store.meta.get("lastSync")?.ok ? store.meta.get("lastSync").at : null), issues:store.importIssues()} : null,
      syncing: mail.isRunning(),
      reminderPreferences: store.meta.get(reminderPreferenceKey(scope.email)) || defaultReminderPreferences,
      pushKey: config.vapid.publicKey,
      subscriptionCount: scope.admin
        ? store.subscriptions().length
        : store.subscriptions().filter((s) => s.ownerEmail === scope.email)
            .length,
    });
  });
  app.get("/api/events", (req, res) => {
    res.set({
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    streams.add(res);
    const heartbeat = setInterval(() => res.write(": keepalive\n\n"), 25000);
    req.on("close", () => {
      clearInterval(heartbeat);
      streams.delete(res);
    });
  });
  app.post("/api/agentmail", ownerOnly, async (req, res) => {
    const apiKey =
        typeof req.body?.apiKey === "string" ? req.body.apiKey.trim() : null,
      inboxId =
        typeof req.body?.inboxId === "string" ? req.body.inboxId.trim() : null;
    if (
      typeof apiKey !== "string" ||
      apiKey.length < 10 ||
      apiKey.length > 2048 ||
      typeof inboxId !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inboxId) ||
      inboxId.length > 254
    )
      return res
        .status(400)
        .json({ error: "Vyplňte adresu schránky a platný API klíč." });
    try {
      await validateAgentMail({ apiKey, inboxId });
      saveConfig({ agentmail: { apiKey, inboxId } });
      res.json({ ok: true });
      void agentmail.restart();
    } catch (error) {
      const failure = agentMailConnectionError(error);
      console.warn("AgentMail connection validation failed:", failure.code);
      res.status(400).json(failure);
    }
  });
  app.delete("/api/agentmail", ownerOnly, (_req, res) => {
    saveConfig({ agentmail: null });
    void agentmail.restart();
    res.json({ ok: true });
  });
  app.post("/api/mailbox", ownerOnly, async (req, res) => {
    const { host, user, password } = req.body || {};
    if (
      typeof host !== "string" ||
      !host.match(/^[a-z0-9][a-z0-9.-]{2,250}$/i) ||
      typeof user !== "string" ||
      user.length > 254 ||
      !user.includes("@") ||
      typeof password !== "string" ||
      !password.length ||
      password.length > 1024
    )
      return res
        .status(400)
        .json({ error: "Vyplňte IMAP server, e-mail a heslo aplikace." });
    const mailbox = { host: host.toLowerCase(), user, password };
    try {
      await testMailbox(mailbox);
      saveConfig({ mailbox });
      res.json({ ok: true });
      void mail.sync();
    } catch {
      res.status(400).json({
        error:
          "Připojení se nezdařilo. Ověřte server, povolení IMAP a heslo aplikace. Údaje nebyly uloženy.",
      });
    }
  });
  app.delete("/api/mailbox", ownerOnly, (_req, res) => {
    if (mail.isRunning())
      return res
        .status(409)
        .json({ error: "Probíhá načítání. Zkuste to za chvíli." });
    saveConfig({ mailbox: null });
    res.json({ ok: true });
  });
  app.post("/api/sync", ownerOnly, async (_req, res) => {
    const result = readConfig().agentmail
      ? await agentmail.sync()
      : await mail.sync();
    if (!result || result.busy)
      return res.status(409).json({ error: "Probíhá načítání. Zkuste to za chvíli." });
    res
      .status(result.error ? 502 : 200)
      .json(
        result.error ? { error: "Schránku se nepodařilo načíst." } : result,
      );
  });
  app.post("/api/push/subscribe", (req, res) => {
    if (!validSubscription(req.body))
      return res
        .status(400)
        .json({ error: "Neplatné přihlášení k upozorněním." });
    store.subscribe(subscriptionId(req.body), req.body, viewer(req).email);
    res.json({ ok: true });
  });
  app.put('/api/reminder-preferences', (req,res) => {
    if (!validReminderPreferences(req.body)) return res.status(400).json({error:'Neplatné nastavení připomínek.'});
    store.meta.set(reminderPreferenceKey(viewer(req).email), req.body);
    res.json({ok:true});
  });
  app.put('/api/data-protection', ownerOnly, (req,res) => {
    const value=req.body;
    if(!value || Object.keys(value).some(k=>!['enabled','retentionDays'].includes(k)) || typeof value.enabled!=='boolean' || ![0,30,90,180,365].includes(value.retentionDays)) return res.status(400).json({error:'Neplatné nastavení uchovávání.'});
    saveConfig({dataProtection:value});res.json({ok:true});
  });
  app.post('/api/backup', ownerOnly, async (_req,res) => {
    const result=await protect(true);
    res.status(result.ok?200:result.busy?409:502).json(result.ok?{ok:true}: {error:result.busy?'Záloha právě probíhá.':result.error});
  });
  const testPushTimes = new Map();
  app.post("/api/push/test", async (req, res) => {
    if (typeof req.body?.endpoint !== "string")
      return res.status(400).json({ error: "Chybí zařízení." });
    const id = subscriptionId(req.body);
    const subscription = store.subscriptions().find((s) => s.id === id);
    if (
      !subscription ||
      (!viewer(req).admin && subscription.ownerEmail !== viewer(req).email)
    )
      return res
        .status(404)
        .json({ error: "Nejprve povolte upozornění na tomto zařízení." });
    if (Date.now() - (testPushTimes.get(id) || 0) < 30000)
      return res
        .status(429)
        .json({ error: "Další test můžete poslat za 30 sekund." });
    testPushTimes.set(id, Date.now());
    if (testPushTimes.size > 1000)
      for (const [key, time] of testPushTimes)
        if (Date.now() - time > 60000) testPushTimes.delete(key);
    const vapid = readConfig().vapid;
    try {
      await webpush.sendNotification(
        subscription.data,
        JSON.stringify({
          title: "Balíčky · test upozornění",
          body: "Upozornění na tomto zařízení fungují.",
          tag: "parcel-notification-test",
        }),
        {
          TTL: 60,
          timeout: 10000,
          vapidDetails: {
            subject: origin,
            publicKey: vapid.publicKey,
            privateKey: vapid.privateKey,
          },
        },
      );
      res.json({ ok: true });
    } catch (error) {
      if ([404, 410].includes(error.statusCode)) {
        store.unsubscribe(id);
        return res
          .status(410)
          .json({ error: "Přihlášení vypršelo. Povolte upozornění znovu." });
      }
      res
        .status(502)
        .json({ error: "Test se nepodařilo odeslat. Zkuste to znovu." });
    }
  });
  app.post("/api/push/status", (req, res) => {
    if (typeof req.body?.endpoint !== "string")
      return res.status(400).json({ error: "Chybí zařízení." });
    const id = subscriptionId(req.body);
    res.json({
      subscribed: store
        .subscriptions()
        .some(
          (s) =>
            s.id === id &&
            (viewer(req).admin
              ? !accessAuth || s.ownerEmail === viewer(req).email
              : s.ownerEmail === viewer(req).email),
        ),
    });
  });
  app.post("/api/push/unsubscribe", (req, res) => {
    if (typeof req.body?.endpoint !== "string")
      return res.status(400).json({ error: "Chybí zařízení." });
    const id = subscriptionId(req.body);
    if (
      store
        .subscriptions()
        .some(
          (s) =>
            s.id === id &&
            (viewer(req).admin || s.ownerEmail === viewer(req).email),
        )
    )
      store.unsubscribe(id);
    res.json({ ok: true });
  });
  app.use("/api", (_req, res) =>
    res.status(404).json({ error: "Nenalezeno." }),
  );
  if (process.env.NODE_ENV === "production") {
    if (!existsSync("dist/index.html"))
      throw new Error("Run npm run build before production start.");
    app.use(express.static("dist", { index: false }));
    app.get("/{*path}", (_req, res) =>
      res.sendFile(join(process.cwd(), "dist/index.html")),
    );
  } else {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }
  app.use((err, _req, res, _next) => {
    console.error("Request failed:", err.code || err.name);
    res.status(err.status === 413 ? 413 : 500).json({
      error:
        err.status === 413
          ? "Požadavek je příliš velký."
          : "Operaci se nepodařilo dokončit.",
    });
  });

  return {
    app,
    port,
    host,
    origin,
    socketPath,
    trustedRequests,
    store,
    mail,
    remind,
    protect,
    agentmail,
    streams,
  };
}
