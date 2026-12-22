import { importIssue } from './import-health.js';
import { withFamily, emailAddresses } from "./family.js";
import WebSocket from "ws";
import { convert } from "html-to-text";
import { AgentMailClient } from "agentmail";
import { parseParcelEmail, hash } from "./parser.js";
export function agentMailSocket(apiKey, Socket = WebSocket) {
  const handlers = {};
  let socket,
    heartbeat,
    alive = true;
  return {
    on(name, callback) {
      handlers[name] = callback;
    },
    sendSubscribe(message) {
      socket.send(
        JSON.stringify({ type: "subscribe", inbox_ids: message.inboxIds }),
      );
    },
    connect() {
      socket = new Socket("wss://ws.agentmail.to/v0", {
        headers: { Authorization: `Bearer ${apiKey}` },
        handshakeTimeout: 20000,
        maxPayload: 4 * 1024 * 1024,
      });
      socket.on("open", () => {
        handlers.open?.();
        heartbeat = setInterval(() => {
          if (!alive) return socket.terminate();
          alive = false;
          socket.ping();
        }, 30000);
      });
      socket.on("pong", () => {
        alive = true;
      });
      socket.on("message", (raw) => {
        try {
          handlers.message?.(JSON.parse(raw.toString()));
        } catch {
          handlers.error?.(new Error("Invalid event"));
        }
      });
      socket.on("error", () =>
        handlers.error?.(new Error("Connection failed")),
      );
      socket.on("close", (code) => {
        clearInterval(heartbeat);
        handlers.close?.({ code });
      });
    },
    close() {
      clearInterval(heartbeat);
      socket?.terminate();
    },
  };
}
const makeClient = (apiKey) => {
  const client = new AgentMailClient({
    apiKey,
    timeoutInSeconds: 20,
    maxRetries: 2,
  });
  return {
    inboxes: client.inboxes,
    websockets: { connect: async () => agentMailSocket(apiKey) },
  };
};
export function parseAgentMessage(message, onInvalid = () => {}) {
  const received = new Date(message.timestamp);
  if (message.timestamp == null || !Number.isFinite(received.getTime())) {
    onInvalid("Zpráva nemá platný čas přijetí. Zpracujte ji ručně.");
    return null;
  }
  if (
    [message.from, message.subject, message.text, message.html].some(
      (v) => v != null && typeof v !== "string",
    ) ||
    (message.to != null && !Array.isArray(message.to))
  ) {
    onInvalid("Zpráva má neplatný formát. Zpracujte ji ručně.");
    return null;
  }
  const text =
    message.text ||
    convert((message.html || "").slice(0, 250000), { wordwrap: false });
  if (Buffer.byteLength(text) > 2 * 1024 * 1024) {
    onInvalid("Zpráva přesahuje 2 MB. Zpracujte ji ručně.");
    return null;
  }
  return parseParcelEmail({
    from: message.from || "",
    subject: message.subject || "",
    text,
    messageId: message.messageId,
    recipientEmails: emailAddresses(
      [
        ...(message.to || []),
        message.headers?.["x-original-to"],
        message.headers?.["delivered-to"],
        ...(text.match(/^(?:To|Komu|Příjemce):.*$/gim) || []),
      ].join(" "),
    ),
    receivedAt: received.toISOString(),
  });
}

export async function validateAgentMail(config, factory = makeClient) {
  const client = factory(config.apiKey);
  await client.inboxes.messages.list(config.inboxId, { limit: 1 });
}
export function createAgentMailWorker(
  store,
  getConfig,
  onChange = () => {},
  factory = makeClient,
) {
  let socket,
    generation = 0,
    running = false,
    requested = false,
    retryTimer;
  let state = { connected: false, syncing: false };
  const status = (patch) => {
    state = { ...state, ...patch };
  };
  async function sync() {
    const config = getConfig().agentmail;
    if (!config) return;
    if (running) {
      requested = true;
      return { busy: true };
    }
    const current = generation;
    running = true;
    status({ syncing: true });
    const key = `agentmail:${hash(config.inboxId)}`;
    const start = new Date();
    try {
      const client = factory(config.apiKey);
      const previous = store.meta.get(key);
      const after = new Date(
        previous
          ? new Date(previous).getTime() - 86400000
          : Date.now() - 30 * 86400000,
      );
      let pageToken,
        count = 0,
        ignored = 0;
      do {
        const page = await client.inboxes.messages.list(config.inboxId, {
          limit: 100,
          after,
          ascending: true,
          pageToken,
        });
        for (const item of page.messages) {
          if (current !== generation) return;
          const seen = `${key}:message:${hash(item.messageId)}`;
          if (store.meta.get(seen)) continue;
          const message = await client.inboxes.messages.get(
            config.inboxId,
            item.messageId,
          );
          if (current !== generation) return;
          let issueReason;
          const parsed = parseAgentMessage(message, (reason) => {
            issueReason = reason;
          });
          if (parsed) {
            const result=store.ingest(withFamily(parsed, getConfig()));
            if (!result.duplicate) count++;
            if(result.unmatched) store.recordImportIssue?.(importIssue({...message,receivedAt:message.timestamp},'Potvrzení nelze jednoznačně přiřadit k zásilce.'));
          } else {
            ignored++;
            store.recordImportIssue?.(
              importIssue(
                {
                  ...message,
                  receivedAt: Number.isFinite(new Date(message.timestamp).getTime())
                    ? message.timestamp
                    : null,
                },
                issueReason,
              ),
            );
          }
          store.meta.set(seen, true);
        }
        pageToken = page.nextPageToken;
      } while (pageToken && current === generation);
      if (current !== generation) return;
      store.meta.set(key, start.toISOString());
      store.meta.set("lastSync", {
        at: new Date().toISOString(),
        ok: true,
        imported: count,
        ignored,
      });
      store.meta.set("lastSuccessfulSync", new Date().toISOString());
      status({ error: null, lastChecked: new Date().toISOString() });
      await onChange();
      return { ok: true, imported: count, ignored };
    } catch {
      if (current === generation) {
        store.meta.set("lastSync", {at:new Date().toISOString(),ok:false,error:"Zprávy se nepodařilo načíst. Automaticky to zkusíme znovu."});
        status({
          error: "Zprávy se nepodařilo načíst. Zkusíme to znovu automaticky.",
        });
      }
      return { error: true };
    } finally {
      running = false;
      status({ syncing: false });
      if (requested) {
        requested = false;
        queueMicrotask(() => void sync());
      }
    }
  }
  async function restart() {
    generation++;
    clearTimeout(retryTimer);
    socket?.close();
    socket = null;
    status({ connected: false, error: null });
    const config = getConfig().agentmail;
    if (!config) return;
    const current = generation;
    try {
      const next = await factory(config.apiKey).websockets.connect({
        reconnectAttempts: 0,
        connectionTimeoutInSeconds: 20,
      });
      if (current !== generation) {
        next.close();
        return;
      }
      socket = next;
      const retry = () => {
        if (current !== generation) return;
        status({ connected: false });
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => void restart(), 30000);
      };
      next.on("open", () => {
        if (current === generation)
          next.sendSubscribe({ type: "subscribe", inboxIds: [config.inboxId] });
      });
      next.on("message", (event) => {
        if (current !== generation) return;
        if (event.type === "subscribed") {
          status({ connected: true, error: null });
          void sync();
        }
        if (
          event.type === "message_received" ||
          (event.type === "event" && event.event_type === "message.received")
        )
          void sync();
        if (event.type === "error") retry();
      });
      next.on("close", retry);
      next.on("error", retry);
      next.connect();
      void sync();
    } catch {
      if (current === generation) {
        status({ error: "Živé připojení se nezdařilo. Obnovujeme spojení." });
        retryTimer = setTimeout(() => void restart(), 30000);
      }
    }
  }
  const timer = setInterval(() => void sync(), 15 * 60000);
  return {
    sync,
    restart,
    state: () => ({ ...state }),
    stop() {
      generation++;
      requested = false;
      clearInterval(timer);
      clearTimeout(retryTimer);
      socket?.close();
    },
  };
}

export function agentMailConnectionError(error) {
  const status = Number.isInteger(error?.statusCode) ? error.statusCode : null;
  const messages = {
    401: "AgentMail odmítl API klíč. Vložte celý platný klíč z AgentMail Console.",
    403: "AgentMail zamítl přístup. Ověřte platnost klíče, dokončené ověření účtu a oprávnění číst zprávy v této schránce.",
    404: "Schránka nebyla nalezena. Zadejte adresu přijímací schránky AgentMail, nikoli přihlašovací e-mail účtu.",
    400: "AgentMail odmítl adresu schránky. Zkopírujte její přesnou přijímací adresu z AgentMail Console.",
    429: "AgentMail dočasně omezuje požadavky. Zkuste připojení za chvíli znovu.",
  };
  return {
    code: status ? `agentmail_http_${status}` : "agentmail_connection_failed",
    error:
      (messages[status] ||
        (status >= 500
          ? "AgentMail je dočasně nedostupný. Zkuste to později."
          : "Server se nedokázal spojit s AgentMail. Zkuste to znovu.")) +
      " Nové údaje nebyly uloženy.",
  };
}
