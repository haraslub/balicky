import { importIssue } from './import-health.js';
import { withFamily, emailAddresses } from "./family.js";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { parseParcelEmail, hash } from "./parser.js";

function clientFor(config) {
  return new ImapFlow({
    host: config.host,
    port: 993,
    secure: true,
    auth: { user: config.user, pass: config.password },
    logger: false,
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 45000,
    tls: { rejectUnauthorized: true },
  });
}
export async function testMailbox(config) {
  const client = clientFor(config);
  try {
    await client.connect();
    await client.mailboxOpen("INBOX", { readOnly: true });
    return true;
  } finally {
    await client.logout().catch(() => {});
  }
}
export async function parseRawEmail(raw, internalDate, onIgnored = () => {}) {
  const email = await simpleParser(raw, {
    skipHtmlToText: false,
    skipImageLinks: true,
    skipTextToHtml: true,
    maxHtmlLengthToParse: 250000,
  });
  let receivedAt =
    (email.date instanceof Date &&
    !isNaN(email.date) &&
    email.date <= new Date(Date.now() + 300000)
      ? email.date
      : internalDate) || new Date();
  const input = {
    from: email.from?.text || "",
    subject: email.subject || "",
    text: email.text || "",
    receivedAt: new Date(receivedAt).toISOString(),
    messageId: email.messageId || "",
    recipientEmails: emailAddresses(
      [
        email.to?.text,
        email.headers.get("x-original-to"),
        email.headers.get("delivered-to"),
        ...((email.text || "").match(/^(?:To|Komu|Příjemce):.*$/gim) || []),
      ].join(" "),
    ),
  };
  const parsed = parseParcelEmail(input);
  if (!parsed) onIgnored(importIssue(input));
  return parsed;
}

export function createMailWorker(store, getConfig, makeClient = clientFor) {
  let running = false;
  return {
    isRunning: () => running,
    async sync() {
      const mailbox = getConfig().mailbox;
      if (!mailbox) return { configured: false };
      if (running) return { busy: true };
      running = true;
      const client = makeClient(mailbox);
      let imported = 0,
        ignored = 0;
      try {
        await client.connect();
        const lock = await client.getMailboxLock("INBOX", { readOnly: true });
        try {
          const validity = String(client.mailbox.uidValidity),
            key = `imap:${hash(`${mailbox.host}:${mailbox.user}`)}:${validity}`;
          const cursor = store.meta.get(key) || 0;
          const since = new Date(Date.now() - 30 * 86400000);
          let uids = await client.search(
            cursor ? { uid: `${cursor + 1}:*` } : { since },
            { uid: true },
          );
          uids = uids
            .filter((uid) => uid > cursor)
            .sort((a, b) => a - b)
            .slice(0, 100);
          // One message at a time: checkpoint only after it is durably processed.
          for (const uid of uids) {
            const meta = await client.fetchOne(
              String(uid),
              { size: true },
              { uid: true },
            );
            if (meta.size > 2 * 1024 * 1024) {
              store.meta.set(
                "mailWarning",
                "Některý e-mail je větší než 2 MB a nebyl zpracován.",
              );
              ignored++;
              store.meta.set(key, uid);
              continue;
            }
            const message = await client.fetchOne(
              String(uid),
              { source: true, internalDate: true },
              { uid: true },
            );
            const parsed = await parseRawEmail(
              message.source,
              message.internalDate,
              issue=>store.recordImportIssue?.(issue),
            );
            if (parsed) {
              if (!store.ingest(withFamily(parsed, getConfig())).duplicate)
                imported++;
            } else ignored++;
            store.meta.set(key, uid);
          }
        } finally {
          lock.release();
        }
        store.meta.set("lastSync", {
          at: new Date().toISOString(),
          ok: true,
          imported,
          ignored,
        });
        store.meta.set("lastSuccessfulSync", new Date().toISOString());
        return { configured: true, imported, ignored };
      } catch (e) {
        // Never persist raw IMAP errors: providers may echo credentials or private content.
        store.meta.set("lastSync", {
          at: new Date().toISOString(),
          ok: false,
          error:
            "Schránku se nepodařilo načíst. Zkontrolujte přístupové údaje a připojení.",
        });
        console.error("Mailbox sync failed:", e.code || e.name);
        return { error: true };
      } finally {
        await client.logout().catch(() => {});
        running = false;
      }
    },
  };
}
