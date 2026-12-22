import test from "node:test";
import assert from "node:assert/strict";
import { groupByPlace } from "../src/places.js";

const now = Date.parse("2026-03-10T07:00:00Z");
const ready = {
  status: "ready",
  direction: "incoming",
  location: "Box, Ukázková 1, Testov",
};

test("a stop shows all statuses, but only current incoming pickups get passes", () => {
  const active = [
    { ...ready, id: "sent", direction: "outgoing" },
    { ...ready, id: "transit", status: "in_transit" },
    { ...ready, id: "late", deadline: "2026-03-10T06:00:00Z" },
    { ...ready, id: "post", status: "to_send", direction: "outgoing" },
    { ...ready, id: "second" },
    {
      ...ready,
      id: "first",
      location: "PPL, Ukázková 1, 12345 Testov",
      deadline: "2026-03-10T09:00:00Z",
    },
  ];
  const places = groupByPlace(active, now);
  assert.equal(places.length, 1);
  assert.equal(places[0].label, "Ukázková 1, Testov");
  assert.deepEqual(
    places[0].pickups.map((p) => p.id),
    ["first", "second"],
  );
  assert.deepEqual(places[0].parcels.slice(0, 2), places[0].pickups);
  assert.deepEqual(new Set(places[0].parcels), new Set(active));
});

test("sort stops by first effective deadline, then Czech address, with unknown locations last", () => {
  const places = groupByPlace(
    [
      { ...ready, location: null, deadline: "2026-03-10T07:15:00Z" },
      { ...ready, location: "   ", status: "unknown" },
      { ...ready, location: "Box, Hlavní 10, Testov" },
      { ...ready, location: "Box, Hlavní 2, Testov" },
      { ...ready, location: "Box, Dlouhá 1, Testov", status: "in_transit" },
      { ...ready, deadline: "2026-03-10T08:00:00Z", deadlinePrecision: "date" },
      {
        ...ready,
        location: "Box, Zelená 5, Testov",
        deadline: "2026-03-10T16:00:00Z",
      },
    ],
    now,
  );
  assert.deepEqual(
    places.map((p) => p.label),
    [
      "Zelená 5, Testov",
      "Ukázková 1, Testov",
      "Hlavní 2, Testov",
      "Hlavní 10, Testov",
      "Dlouhá 1, Testov",
      null,
    ],
  );
  assert.equal(places.at(-1).parcels.length, 2);
  assert.equal(places.at(-1).pickups.length, 1);
  assert.deepEqual(groupByPlace([], now), []);
});
