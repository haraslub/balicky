import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../server/store.js";
import { hash, parseParcelEmail } from "../server/parser.js";
import { previewDatabase, skippedOrders } from "../server/repair-history.js";
import { repairHistory } from "../server/history-repair.js";

const shipping = {
  from: "no-reply@vinted.cz",
  subject: "Modré kostky kód pro odeslání / přepravní štítek",
  text: "Předmět: Modré kostky\nSledovací číslo: 9876543210",
  receivedAt: "2026-01-01T09:00:00Z",
};
const posted = {
  from: "info@zasilkovna.cz",
  subject: "Zásilka byla převzata do dopravy",
  text: "Zásilka číslo Z9876543210 bude doručována zvolenému příjemci.",
  receivedAt: "2026-01-02T09:00:00Z",
};
const completion = {
  from: "no-reply@vinted.cz",
  subject: "Objednávka byla dokončena",
  text: "Kupující potvrdil/a, že předmět Modré kostky v pořádku dorazil.",
  receivedAt: "2026-01-03T09:00:00Z",
};
const gls = {
  ...posted,
  from: "info@gls-czech.com",
  subject: "GLS - Převzetí balíku č. 9876543210 ve výdejním místě",
  text: "Převzali jsme váš balík do přepravy.",
};
const mail = (input, owner = "Alex") => ({ ...parseParcelEmail(input), owner });
const noChanges = (counts) =>
  assert.ok(Object.values(counts).every((n) => n === 0));

test("an outgoing label, a handoff and a buyer confirmation stay together in either import order", () => {
  for (const carrier of [posted, gls]) {
    for (const order of [
      [shipping, carrier, completion],
      [carrier, shipping, completion],
      [shipping, completion, carrier],
    ]) {
      const s = createStore(":memory:");
      for (const input of order) s.ingest(mail(input));
      assert.equal(s.list().length, 1);
      const [p] = s.list();
      assert.equal(p.status, "collected");
      assert.equal(p.direction, "outgoing");
      assert.equal(p.title, "Modré kostky");
      assert.equal(p.carrier, carrier === gls ? "GLS" : "Zásilkovna");
      assert.equal(s.messages(p.id).length, 3);
      assert.equal(s.ingest(mail(carrier)).duplicate, true);
      noChanges(repairHistory(s.db));
      s.close();
    }
  }
});

test("matching digits cannot link other owners, shared records, unrelated or distant carrier mail", () => {
  for (const [owner, patch, input] of [
    ["Sam", {}, posted],
    ["Alex", { sharedWith: ["Sam"] }, posted],
    ["Alex", { done: true }, posted],
    ["Alex", {}, { ...posted, receivedAt: "2026-03-01T09:00:00Z" }],
    [
      "Alex",
      {},
      {
        ...posted,
        subject: "Přijali jsme zásilku",
        text: "Z9876543210 je na cestě.",
      },
    ],
  ]) {
    const s = createStore(":memory:");
    const { parcel } = s.ingest(mail(shipping));
    s.updateDetails(parcel.id, patch);
    s.ingest(mail(input, owner));
    noChanges(repairHistory(s.db));
    assert.equal(s.list().length, 2);
    s.close();
  }
});

test("repair replays legacy direction before joining a unique completion, and preserves the source during preview", () => {
  const s = createStore(":memory:");
  s.ingest({
    ...mail(shipping),
    status: "unknown",
    directionExplicit: false,
    direction: "incoming",
  });
  s.ingest(mail(posted));
  assert.equal(s.ingest(mail(completion)).unmatched, true);
  const db = previewDatabase(s.db);
  const result = repairHistory(db);
  assert.equal(result.labels, 1);
  assert.equal(result.shipments, 1);
  assert.equal(result.deliveries, 1);
  assert.equal(db.prepare("SELECT count(*) n FROM parcels").get().n, 1);
  assert.equal(
    db
      .prepare("SELECT count(*) n FROM messages WHERE parcel_id IS NOT NULL")
      .get().n,
    3,
  );
  noChanges(repairHistory(db));
  assert.equal(s.list().length, 2);
  assert.ok(s.list().every((p) => p.status !== "collected"));
  db.close();
  s.close();
});

test("GLS support replies follow the shipment, never the ticket or a quoted delivery claim", () => {
  const s = createStore(":memory:");
  const initial = mail({
    ...gls,
    subject: "GLS - Neúspěšné doručení balíku",
    text: "Číslo balíku: 9876543210",
  });
  const reply = mail({
    ...gls,
    subject: "Re: Balik Cislo- 9876543210 [glscz#12345678]",
    text: "Váš balík byl již vrácen odesílateli.",
    receivedAt: completion.receivedAt,
  });
  assert.equal(reply.status, "returned");
  assert.equal(reply.tracking, "9876543210");
  assert.equal(
    mail({
      ...reply.parserInput,
      text: "Prověřujeme.\n> Váš balík byl již vrácen odesílateli.",
    }).status,
    "unknown",
  );
  const { parcel } = s.ingest(initial);
  s.ingest({
    ...reply,
    tracking: null,
    status: "unknown",
    fingerprint: "legacy",
  });
  assert.equal(repairHistory(s.db).replies, 1);
  assert.equal(s.list().length, 1);
  assert.equal(s.list()[0].status, "returned");
  assert.equal(s.messages(parcel.id).length, 2);
  noChanges(repairHistory(s.db));
  s.close();
});

test("Alza replay uses only previously seen mail and exact existing orders and keeps cancellation distinct", async () => {
  const s = createStore(":memory:");
  const input = {
    from: "shipping@alza.cz",
    subject: "Už to chystáme. / Obj. č. 9000000001",
    text: "",
    receivedAt: shipping.receivedAt,
  };
  s.ingest(mail(input));
  const box = {
    ...input,
    subject: "Připraveno k vyzvednutí na AlzaDrive / Obj. č. 9000000001",
    text: "Kód pro vyzvednutí Částka k úhradě K vyzvednutí do 123 456 Uhrazeno Pátku 2.1. 23:59",
    timestamp: new Date(posted.receivedAt),
    messageId: "notice",
    to: ["alex@example.test"],
  };
  const cancel = {
    ...box,
    subject: "Objednávka 9000000001 byla zrušena",
    text: "Nebyla vyzvednuta.",
    timestamp: new Date(completion.receivedAt),
    messageId: "cancel",
  };
  const config = {
    agentmail: { inboxId: "test" },
    family: [{ name: "Alex", emails: box.to }],
  };
  for (const m of [box, cancel])
    s.meta.set(
      "agentmail:" + hash("test") + ":message:" + hash(m.messageId),
      true,
    );
  const events = await skippedOrders(s.db, config, {
    inboxes: {
      messages: {
        list: async (_, q) =>
          q.pageToken
            ? { messages: [cancel] }
            : {
                messages: [box, { ...box, messageId: "unseen" }],
                nextPageToken: "more",
              },
        get: async (_, id) => (id === "notice" ? box : cancel),
      },
    },
  });
  assert.equal(events.length, 2);
  assert.equal(events[0].deadline, "2026-01-02T22:59:00.000Z");
  assert.doesNotMatch(events[0].deadlineEvidence, /123/);
  assert.equal(
    mail({ ...input, subject: "Připraveno na pobočce / Obj. č. 9000000001" })
      .status,
    "ready",
  );
  noChanges(
    repairHistory(s.db, [
      { ...events[0], owner: "Sam" },
      { ...events[1], tracking: "9000000002" },
    ]),
  );
  assert.equal(repairHistory(s.db, events).alzaNotices, 2);
  assert.equal(s.list()[0].status, "cancelled");
  assert.equal(s.list()[0].deadline, null);
  noChanges(repairHistory(s.db, events));
  s.close();
});

test("repair rolls back every edit if a later record cannot be saved", () => {
  const s = createStore(":memory:");
  s.ingest({
    ...mail(shipping),
    status: "unknown",
    direction: "incoming",
    directionExplicit: false,
  });
  s.ingest(mail(posted));
  const before = s.list();
  s.db.exec(
    "CREATE TRIGGER refuse BEFORE DELETE ON parcels BEGIN SELECT RAISE(ABORT,'test failure'); END",
  );
  assert.throws(() => repairHistory(s.db), /test failure/);
  assert.deepEqual(s.list(), before);
  assert.equal(
    s.messages(before.find((p) => p.status === "unknown").id)[0].status,
    "unknown",
  );
  s.close();
});

test("a conflicting owner or an old transaction cannot complete an outgoing sale", () => {
  const s = createStore(":memory:");
  s.ingest(mail(shipping));
  s.ingest(mail(posted));
  assert.equal(s.ingest(mail(completion, "Sam")).unmatched, true);
  assert.equal(
    s.ingest(
      mail({
        ...completion,
        receivedAt: "2026-03-01T10:00:00Z",
        text: completion.text + " Děkujeme.",
      }),
    ).unmatched,
    true,
  );
  noChanges(repairHistory(s.db));
  assert.equal(s.list()[0].status, "in_transit");
  s.close();
});
