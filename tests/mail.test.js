import test from "node:test";
import assert from "node:assert/strict";
import { createMailWorker } from "../server/mail.js";
import { createStore } from "../server/store.js";
const mailbox = {
  host: "imap.example.test",
  user: "fixture@example.test",
  password: "fixture-only",
};
test("automatic IMAP ingestion checkpoints UIDs, deduplicates and reads without modifying messages", async () => {
  const store = createStore(":memory:");
  let readonly = false,
    fetches = 0;
  const raw = Buffer.from(
    "From: info@ppl.cz\r\nSubject: Zasilka\r\nDate: Fri, 18 Sep 2026 12:00:00 +0200\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nČíslo zásilky: 1234567890\nZásilka připravena k vyzvednutí. Vyzvedněte do 20. 9. 2026 v 18:00.",
  );
  const makeClient = () => ({
    mailbox: { uidValidity: 123 },
    connect: async () => {},
    logout: async () => {},
    getMailboxLock: async (_name, opts) => {
      readonly = opts.readOnly;
      return { release() {} };
    },
    search: async () => [1, 2],
    fetchOne: async (_uid, fields) => {
      fetches++;
      return fields.size
        ? { size: raw.length }
        : { source: raw, internalDate: new Date() };
    },
  });
  const worker = createMailWorker(store, () => ({ mailbox }), makeClient);
  assert.deepEqual(await worker.sync(), {
    configured: true,
    imported: 1,
    ignored: 0,
  });
  assert.equal(readonly, true);
  assert.equal(store.list().length, 1);
  await worker.sync();
  assert.equal(fetches, 4);
  assert.equal(store.meta.get("lastSync").ok, true);
  store.close();
});
test("failed sync leaves actionable health state without exposing provider errors", async () => {
  const store = createStore(":memory:");
  const worker = createMailWorker(
    store,
    () => ({ mailbox }),
    () => ({
      connect: async () => {
        throw new Error("fixture-only secret error");
      },
      logout: async () => {},
    }),
  );
  assert.deepEqual(await worker.sync(), { error: true });
  assert.equal(store.meta.get("lastSync").ok, false);
  assert.ok(
    !JSON.stringify(store.meta.get("lastSync")).includes("fixture-only"),
  );
  store.close();
});
