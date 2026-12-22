import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../server/store.js";
import { reconcilePacketa } from "../server/reconcile.js";

test("Packeta repair preserves canonical pickup/manual state and all email evidence", () => {
  const s = createStore(":memory:");
  const legacy = {
    carrier: "Zásilkovna",
    tracking: "1234567890",
    status: "unknown",
    direction: "incoming",
    source: "Vinted",
    owner: "Alex",
    subject: "Kód pro odeslání předmětu „Test“",
    sourceText: "Zásilkovna\nČíslo zásilky: 1234567890",
    receivedAt: "2026-09-20T09:00:00Z",
    fingerprint: "old",
  };
  s.ingest(legacy);
  const { parcel } = s.ingest({
    ...legacy,
    tracking: "Z1234567890",
    status: "collected",
    directionExplicit: true,
    receivedAt: "2026-09-22T09:00:00Z",
    fingerprint: "new",
  });
  s.archive(parcel.id, true);
  assert.equal(reconcilePacketa(s.db).length, 1);
  assert.equal(s.list().length, 2);
  assert.equal(reconcilePacketa(s.db, { apply: true }).length, 1);
  assert.equal(s.list().length, 1);
  assert.equal(s.list()[0].id, parcel.id);
  assert.equal(s.list()[0].status, "collected");
  assert.equal(s.list()[0].archived, true);
  assert.equal(s.messages(parcel.id).length, 2);
  assert.equal(reconcilePacketa(s.db, { apply: true }).length, 0);
  s.close();
});
test("Packeta repair refuses conflicting metadata without mutating records", () => {
  const s = createStore(":memory:");
  const e = {
    carrier: "Zásilkovna",
    tracking: "1234567890",
    status: "unknown",
    source: "Vinted",
    owner: "Alex",
    subject: "Kód pro odeslání předmětu „Test“",
    sourceText: "Zásilkovna\nČíslo zásilky: 1234567890",
    receivedAt: "2026-09-20T09:00:00Z",
    fingerprint: "old",
  };
  s.ingest(e);
  s.ingest({
    ...e,
    tracking: "Z1234567890",
    owner: "Other",
    fingerprint: "new",
  });
  const before = s.list();
  assert.throws(() => reconcilePacketa(s.db, { apply: true }));
  assert.deepEqual(s.list(), before);
  s.close();
});
