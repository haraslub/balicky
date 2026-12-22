import test from "node:test";
import assert from "node:assert/strict";
import { inbox, parcelStatus } from "../src/inbox.js";
const now = Date.parse("2026-03-10T07:00:00Z");
const ready = {
  status: "ready",
  direction: "incoming",
  location: "Box, Testovací 4, Testov",
  pickupCode: "001234",
};
const ids = (items) => items.map((p) => p.id);

test("parcel lists separate actionable pickups, sending, transit and unresolved items", () => {
  const parcels = [
    { ...ready, id: "later" },
    { ...ready, id: "expired", deadline: "2026-03-10T06:00:00Z" },
    { ...ready, id: "out", direction: "outgoing" },
    { ...ready, id: "send", direction: "outgoing", status: "to_send" },
    { ...ready, id: "soon", deadline: "2026-03-10T08:00:00Z" },
    { ...ready, id: "unknown", status: "unknown" },
    { ...ready, id: "delivery", status: "in_transit" },
  ];
  const { sections, places, passes } = inbox(parcels, now);
  assert.deepEqual(ids(sections.pickup), ["soon", "later"]);
  assert.deepEqual(ids(sections.send), ["send"]);
  assert.deepEqual(ids(sections.transit), ["out", "delivery"]);
  assert.deepEqual(ids(sections.review), ["expired", "unknown"]);
  assert.deepEqual(ids(passes), ids(sections.pickup));
  assert.deepEqual(places[0].pickups, passes);
  assert.equal(parcelStatus(parcels[2], now), "Čeká na příjemce");
  assert.equal(parcelStatus(parcels[1], now), "Ke kontrole");
});

test("finished and archived items stay accessible only in parcel history", () => {
  const parcels = [
    { ...ready, id: "archived", archived: true },
    {
      ...ready,
      id: "collected",
      status: "collected",
      manualPickup: { previousStatus: "ready" },
    },
    { ...ready, id: "returned", status: "returned" },
  ];
  const { sections, places, passes, history } = inbox(parcels, now);
  assert.deepEqual(history, parcels);
  assert.deepEqual(Object.values(sections).flat(), []);
  assert.deepEqual(places, []);
  assert.deepEqual(passes, []);
  assert.equal(parcelStatus(history[0], now), "Archivováno");
});

test("14 days of silence groups old records without asserting a pickup", () => {
  const cutoff = now - 14 * 86400000;
  const old = {
    lastEventAt: new Date(cutoff).toISOString(),
    direction: "incoming",
    status: "in_transit",
  };
  const expired = { ...old, status: "ready", deadline: "2026-02-14T11:00:00Z" };
  const current = { ...old, lastEventAt: new Date(cutoff + 1).toISOString() };
  const pickup = { ...old, ...ready };
  const posting = {
    ...old,
    status: "to_send",
    direction: "outgoing",
    deadline: "2026-03-11T12:00:00Z",
  };
  const cancelled = { ...old, status: "cancelled" };
  const manual = { ...old, manualDoneAt: "2026-03-09" };
  const { sections, stale, history, passes, places } = inbox(
    [old, expired, current, pickup, posting, manual, cancelled],
    now,
  );
  assert.deepEqual(stale, [old, expired]);
  assert.deepEqual(sections.transit, [current]);
  assert.deepEqual(sections.send, [posting]);
  assert.deepEqual(passes, [pickup]);
  assert.equal(places.flatMap((p) => p.parcels).length, 3);
  assert.deepEqual(history, [manual, cancelled]);
  assert.equal(parcelStatus(manual, now), "Vyřízeno ručně");
  assert.equal(parcelStatus(cancelled, now), "Zrušeno");
  assert.equal(old.status, "in_transit");
});
