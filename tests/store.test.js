import test from "node:test";
import assert from "node:assert/strict";
import { createStore } from "../server/store.js";
import { parseParcelEmail } from "../server/parser.js";
import { dueReminders, validSubscription } from "../server/reminders.js";
function event(text, date = "2026-09-18T10:00:00Z") {
  return parseParcelEmail({
    from: "info@ppl.cz",
    subject: "Zásilka",
    text: `Číslo zásilky: 1234567890\n${text}`,
    receivedAt: date,
  });
}
test("Alza explicitly incoming orders stay incoming after preparation and backfill", () => {
  const s = createStore(":memory:");
  const alza = (subject, receivedAt) => parseParcelEmail({
    from: "sluzebnicek@alza.cz", subject, text: "Objednávka 9000000002",
    receivedAt,
  });
  s.ingest(alza("Už to chystáme. / Obj. č. 9000000002", "2026-09-30T19:44:07Z"));
  assert.equal(s.list()[0].direction, "incoming");
  s.ingest(alza("Děkujeme za objednávku 9000000002", "2026-09-30T18:00:00Z"));
  assert.equal(s.list()[0].direction, "incoming");
  s.close();
});
test("idempotent import and later completion preserve single parcel", () => {
  const s = createStore(":memory:");
  const e = event(
    "Zásilka připravena k vyzvednutí. Vyzvedněte do 20. 9. 2026 v 18:00.",
  );
  s.ingest(e);
  assert.equal(s.ingest(e).duplicate, true);
  assert.equal(s.list().length, 1);
  s.ingest(event("Zásilka byla vyzvednuta.", "2026-09-19T10:00:00Z"));
  assert.equal(s.list().length, 1);
  assert.equal(s.list()[0].status, "collected");
  assert.equal(s.list()[0].deadline, null);
  assert.equal(s.messages(s.list()[0].id).length, 2);
  s.close();
});
test("older and delayed transit events never undo completed pickup", () => {
  const s = createStore(":memory:");
  s.ingest(event("Zásilka byla vyzvednuta.", "2026-09-19T10:00:00Z"));
  s.ingest(event("Zásilka je na cestě."));
  assert.equal(s.list()[0].status, "collected");
  s.ingest(event("Zásilka je na cestě. Děkujeme.", "2026-09-20T10:00:00Z"));
  assert.equal(s.list()[0].status, "collected");
  s.close();
});
test("outgoing shipment stays outgoing through recipient pickup phase", () => {
  const s = createStore(":memory:");
  s.ingest(event("Odešlete balíček do 20. 9. 2026."));
  s.ingest(
    event(
      "Zásilka připravena k vyzvednutí. Vyzvedněte do 23. 9. 2026 v 18:00.",
      "2026-09-21T10:00:00Z",
    ),
  );
  assert.equal(s.list()[0].direction, "outgoing");
  assert.equal(
    dueReminders(s.list(), new Date("2026-09-23T10:00:00Z")).length,
    0,
  );
  s.close();
});
test("unidentified parcels do not merge by carrier alone", () => {
  const s = createStore(":memory:");
  for (const text of [
    "Váš balík čeká na vyzvednutí.",
    "Další balík čeká na vyzvednutí.",
  ])
    s.ingest(parseParcelEmail({ from: "info@ppl.cz", subject: "Balík", text }));
  assert.equal(s.list().length, 2);
  s.close();
});
test("reminders only for active actionable known deadlines; excludes pickup code", () => {
  const s = createStore(":memory:");
  s.ingest(
    event(
      "Zásilka připravena k vyzvednutí. Vyzvedněte do 20. 9. 2026 v 18:00.\nPIN: 888888",
    ),
  );
  const now = new Date("2026-09-20T14:00:00Z"),
    reminders = dueReminders(s.list(), now);
  assert.equal(reminders.length, 1);
  assert.ok(reminders[0].key.endsWith(":4h"));
  assert.ok(!JSON.stringify(reminders).includes("888888"));
  s.archive(s.list()[0].id, true);
  assert.equal(dueReminders(s.list(), now).length, 0);
  s.close();
});
test("push subscriptions reject arbitrary URLs and missing keys", () => {
  const subscription = {
    endpoint: "https://web.push.apple.com/token",
    keys: { p256dh: "abc", auth: "abc" },
  };
  assert.equal(validSubscription(subscription), true);
  assert.equal(
    validSubscription({ ...subscription, endpoint: "http://127.0.0.1/" }),
    false,
  );
  assert.equal(
    validSubscription({
      ...subscription,
      endpoint: "https://web.push.apple.com.evil.test/",
    }),
    false,
  );
  assert.equal(validSubscription({ endpoint: subscription.endpoint }), false);
});

test("email confirms manual pickup and prevents undo after confirmed collection", () => {
  const s = createStore(":memory:");
  const { parcel } = s.ingest(event("Zásilka připravena k vyzvednutí. Vyzvedněte do 20. 9. 2026 v 18:00."));
  s.updateDetails(parcel.id, { collected: true });
  s.ingest(event("Zásilka na vás čeká. Vyzvedněte do 20. 9. 2026.", "2026-09-19T09:00:00Z"));
  assert.equal(s.list()[0].status, "collected");
  assert.ok(s.list()[0].manualPickup);
  s.ingest(event("Zásilka byla vyzvednuta.", "2026-09-19T10:00:00Z"));
  assert.equal(s.list()[0].manualPickup, null);
  s.updateDetails(parcel.id, { collected: false });
  assert.equal(s.list()[0].status, "collected");
  assert.equal(s.list()[0].deadline, null);
  assert.equal(dueReminders(s.list(), new Date("2026-09-20T14:00:00Z")).length, 0);
  s.close();
});

test("unique Vinted completion closes only the matching outgoing parcel", () => {
  const s = createStore(":memory:");
  const shipment = (tracking, title) =>
    parseParcelEmail({
      from: "shipping@relay.vinted.com",
      subject: "Zásilka byla převzata do dopravy",
      text: `Zásilkovna: číslo zásilky ${tracking}\nPředmět: ${title}\nProdali jste předmět.`,
      receivedAt: "2026-09-23T10:00:00Z",
    });
  s.ingest(shipment("Z1234567890", "Tři barevné tužky"));
  s.ingest(shipment("Z1234567891", "Jiná položka"));
  const completion = parseParcelEmail({
    from: "no-reply@vinted.cz",
    subject: "Objednávka byla dokončena",
    text: "Kupující potvrdil/a, že předmět Tři barevné tužky v pořádku dorazil.",
    receivedAt: "2026-09-25T14:33:00Z",
  });
  assert.equal(s.ingest(completion).parcel.status, "collected");
  assert.equal(s.ingest(completion).duplicate, true);
  assert.equal(s.list().length, 2);
  assert.equal(s.list().find((p) => p.tracking === "Z1234567891").status, "in_transit");
  s.ingest(shipment("Z1234567890", "Tři barevné tužky"));
  assert.equal(s.list().find((p) => p.tracking === "Z1234567890").status, "collected");
  s.close();
});

test("ambiguous Vinted item names cannot close either parcel", () => {
  const s = createStore(":memory:");
  for (const tracking of ["Z1234567890", "Z1234567891"])
    s.ingest(
      parseParcelEmail({
        from: "shipping@relay.vinted.com",
        subject: "Zásilka byla převzata do dopravy",
        text: `Zásilkovna: číslo zásilky ${tracking}\nPředmět: Stejné body\nProdali jste předmět.`,
        receivedAt: "2026-09-23T10:00:00Z",
      }),
    );
  const completion = parseParcelEmail({
    from: "no-reply@vinted.cz",
    subject: "Objednávka byla dokončena",
    text: "Kupující potvrdil/a, že předmět Stejné body v pořádku dorazil.",
    receivedAt: "2026-09-25T14:33:00Z",
  });
  assert.equal(s.ingest(completion).unmatched, true);
  assert.equal(s.list().every((p) => p.status !== "collected"), true);
  s.close();
});

test("parcel sharing survives incoming email updates and can be revoked", () => {
  const s = createStore(":memory:");
  s.ingest(event("Zásilka je na cestě."));
  const id = s.list()[0].id;
  s.updateDetails(id, {sharedWith:["Alex"]});
  s.ingest(event("Zásilka připravena k vyzvednutí.", "2026-09-19T10:00:00Z"));
  assert.deepEqual(s.list()[0].sharedWith, ["Alex"]);
  s.updateDetails(id, {sharedWith:[]});
  assert.deepEqual(s.list()[0].sharedWith, []);
  s.close();
});

test('group collection is atomic and undo preserves subsequent email confirmations', () => {
 const s=createStore(':memory:');
 const event=tracking=>({fingerprint:tracking,tracking,carrier:'PPL',status:'ready',direction:'incoming',directionExplicit:true,receivedAt:'2026-01-01',location:'Box, Main 1, Prague'});
 const first=s.ingest(event('1')).parcel, second=s.ingest(event('2')).parcel;
 assert.throws(()=>s.collectGroup([first.id,'missing'],'batch'));
 assert.equal(s.list().find(p=>p.id===first.id).status,'ready');
 s.collectGroup([first.id,second.id],'batch');
 s.ingest({...event('1'),fingerprint:'confirmation',status:'collected',receivedAt:'2026-01-02'});
 assert.deepEqual(s.collectGroup([first.id,second.id],'batch',true),[second.id]);
 assert.equal(s.list().find(p=>p.id===first.id).status,'collected');
 assert.equal(s.list().find(p=>p.id===second.id).status,'ready');
 s.close();
});

test("manual Done silences reminders, preserves evidence and yields to a new pickup", () => {
  const s = createStore(":memory:");
  const {parcel} = s.ingest(event("Zásilka připravena k vyzvednutí. Vyzvedněte do 20. 9. 2026 v 18:00."));
  const done = s.updateDetails(parcel.id,{done:true});
  assert.equal(done.status,"ready");
  assert.ok(done.manualDoneAt);
  assert.deepEqual(dueReminders([done],new Date("2026-09-20T14:00:00Z")),[]);
  assert.deepEqual(s.updateDetails(parcel.id,{done:false}),parcel);
  s.updateDetails(parcel.id,{done:true});
  s.ingest(event("Zásilka je na cestě.","2026-09-19T10:00:00Z"));
  assert.ok(s.list()[0].manualDoneAt);
  s.ingest(event("Zásilka připravena k vyzvednutí. PIN: 111222","2099-01-01T10:00:00Z"));
  assert.equal(s.list()[0].manualDoneAt,null);
  s.updateDetails(parcel.id,{done:true});
  s.ingest(event("Zásilka byla vyzvednuta.","2099-01-02T10:00:00Z"));
  assert.equal(s.list()[0].manualDoneAt,null);
  assert.equal(s.list()[0].status,"collected");
  s.close();
});

test("a delayed transit update cannot hide collection in either import order", () => {
  const collected = event("Zásilka byla vyzvednuta.");
  const transit = event("Zásilka je na cestě.", "2026-09-20T10:00:00Z");
  for (const order of [
    [transit, collected],
    [collected, transit],
  ]) {
    const store = createStore(":memory:");
    for (const e of order) store.ingest(e);
    assert.equal(store.list()[0].status, "collected");
    assert.equal(store.list()[0].lastEventAt, transit.receivedAt);
    store.close();
  }
});
test("older ready notices fill missing deadline evidence without replacing newer corrections", () => {
  const store = createStore(":memory:");
  const earlier = event(
    "Zásilka připravena k vyzvednutí. Vyzvedněte do 20. 9. 2026 v 18:00.",
  );
  const reminder = event(
    "Zásilka připravena k vyzvednutí.",
    "2026-09-19T10:00:00Z",
  );
  store.ingest(reminder);
  const p = store.ingest(earlier).parcel;
  assert.equal(p.deadline, earlier.deadline);
  assert.equal(p.deadlineEvidence, earlier.deadlineEvidence);
  assert.deepEqual(p.reviewReasons, []);
  const correction = "2026-09-21T17:00:00Z";
  store.updateExtraction(p.id, { deadline: correction });
  store.ingest({ ...earlier, fingerprint: "other" });
  assert.equal(store.list()[0].deadline, correction);
  store.close();
});
test("distinct Packeta link-only IDs stay distinct and exact replays stay deduplicated", () => {
  const store = createStore(":memory:");
  const parse = (id) =>
    parseParcelEmail({
      from: "info@packeta.com",
      subject: "Zásilka je na cestě",
      text: "Číslo zásilky: https://tracking.packeta.com/?id=" + id + "\nSledovat",
    });
  for (const id of ["Z1234567890", "Z1234567891"]) {
    const input = parse(id);
    assert.equal(input.tracking, id);
    store.ingest(input);
    assert.equal(store.ingest(parse(id)).duplicate, true);
  }
  assert.equal(store.list().length, 2);
  store.close();
});

test("the newest dated notice wins across import orders unless corrected manually", () => {
  const first = event("Vyzvedněte do 21. 9. 2026.");
  const extension = event("Vyzvedněte do 23. 9. 2026.", "2026-09-19T10:00:00Z");
  const reminder = event("Zásilka připravena k vyzvednutí.", "2026-09-20T10:00:00Z");
  assert.ok(extension.deadline);
  for (const order of [
    [first, extension, reminder],
    [first, reminder, extension],
    [extension, reminder, first],
    [reminder, extension, first],
    [reminder, first, extension],
  ]) {
    const store = createStore(":memory:");
    for (const message of order) store.ingest(message);
    const [parcel] = store.list();
    assert.equal(parcel.deadline, extension.deadline);
    assert.equal(parcel.deadlineEvidence, extension.deadlineEvidence);
    assert.equal(parcel.lastEventAt, reminder.receivedAt);
    store.close();
  }
  const store = createStore(":memory:");
  store.ingest(reminder);
  const { parcel } = store.ingest(first);
  const correction = "2026-09-24T10:00:00Z";
  store.updateExtraction(parcel.id, { deadline: correction });
  store.ingest(extension);
  assert.equal(store.list()[0].deadline, correction);
  store.close();
});
