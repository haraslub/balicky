import test from "node:test";
import assert from "node:assert/strict";
import webpush from "web-push";
import { createStore } from "../server/store.js";
import { parseParcelEmail } from "../server/parser.js";
import { createReminderWorker, dueReminders } from "../server/reminders.js";
test("new pickup with no deadline is still announced without inventing expiry", () => {
  const p = {
    id: "a",
    status: "ready",
    direction: "incoming",
    carrier: "PPL",
    lastEventAt: "2026-09-18T10:00:00Z",
  };
  const reminders = dueReminders([p], new Date("2026-09-18T11:00:00Z"));
  assert.equal(reminders.length, 1);
  assert.match(reminders[0].body, /termín v e-mailu nebyl uveden/);
});
test("push worker deduplicates deliveries and removes expired subscriptions", async (t) => {
  const s = createStore(":memory:");
  s.ingest(
    parseParcelEmail({
      from: "info@ppl.cz",
      subject: "Zásilka",
      text: "Číslo zásilky: 1234567890\nZásilka připravena k vyzvednutí.",
      receivedAt: new Date().toISOString(),
    }),
  );
  s.subscribe("ok", { endpoint: "https://web.push.apple.com/test" });
  s.subscribe("expired", { endpoint: "https://web.push.apple.com/expired" });
  const mock = t.mock.method(
    webpush,
    "sendNotification",
    async (subscription) => {
      if (subscription.endpoint.endsWith("expired")) throw { statusCode: 410 };
    },
  );
  const deliver = createReminderWorker(s, () => ({
    vapid: webpush.generateVAPIDKeys(),
  }));
  await deliver();
  await deliver();
  assert.equal(mock.mock.callCount(), 2);
  assert.equal(s.subscriptions().length, 1);
  s.close();
});

test("shared reminders reach Alex and stop after revocation", async (t) => {
  const s = createStore(":memory:");
  s.ingest(
    parseParcelEmail({
      from: "info@ppl.cz",
      subject: "Zásilka",
      text: "Číslo zásilky: 1234567890\nZásilka připravena k vyzvednutí.",
      receivedAt: new Date().toISOString(),
    }),
  );
  const id = s.list()[0].id;
  s.updateDetails(id, { owner: "Sam", sharedWith: ["Alex"] });
  s.subscribe(
    "alex",
    { endpoint: "https://web.push.apple.com/alex" },
    "alex@example.com",
  );
  const mock = t.mock.method(webpush, "sendNotification", async () => {});
  const worker = createReminderWorker(s, () => ({
    vapid: webpush.generateVAPIDKeys(),
    family: [{ name: "Alex", emails: ["alex@example.com"] }],
  }));
  await worker();
  assert.equal(mock.mock.callCount(), 1);
  s.updateDetails(id, { sharedWith: [] });
  s.subscribe(
    "alex-new",
    { endpoint: "https://web.push.apple.com/alex-new" },
    "alex@example.com",
  );
  await worker();
  assert.equal(mock.mock.callCount(), 1);
  s.close();
});

test('reminder timing is selectable and disabled preferences never deliver', () => {
 const now=new Date('2026-01-01T12:00:00Z');
 const p={id:'a',status:'ready',direction:'incoming',lastEventAt:'2025-12-25',deadline:'2026-01-01T14:00:00Z',deadlinePrecision:'time'};
 const prefs={enabled:true,arrival:false,hours:[24],overdue:false};
 assert.match(dueReminders([p],now,prefs)[0].key,/:24h$/);
 assert.equal(dueReminders([p],now,{...prefs,enabled:false}).length,0);
 assert.equal(dueReminders([p],now,{...prefs,hours:[1]}).length,0);
 assert.equal(dueReminders([p],new Date('2026-01-02'),prefs).length,0);
});

test("date-only reminders agree with pickup passes through Prague midnight", () => {
  const p = {
    id: "day",
    status: "ready",
    direction: "incoming",
    deadlinePrecision: "date",
    deadline: "2026-09-30T07:00:00Z",
  };
  const prefs = { enabled: true, arrival: false, hours: [], overdue: true };
  for (const time of ["2026-09-30T07:01:00Z", "2026-09-30T21:59:59Z"])
    assert.deepEqual(dueReminders([p], new Date(time), prefs), []);
  assert.match(
    dueReminders([p], new Date("2026-09-30T22:00:00Z"), prefs)[0].key,
    /:due$/,
  );
});
