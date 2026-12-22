import test from "node:test";
import assert from "node:assert/strict";
import { effectiveDeadline, pickupUrgency } from "../src/deadline.js";

const parcel = (overrides = {}) => ({
  status: "ready",
  direction: "incoming",
  deadline: "2026-09-30T12:00:00.000Z",
  deadlinePrecision: "time",
  ...overrides,
});

test("shows pickup urgency only during the final 24 hours", () => {
  assert.equal(
    pickupUrgency(parcel(), Date.parse("2026-09-29T12:00:00.000Z")),
    null,
  );
  assert.deepEqual(
    pickupUrgency(parcel(), Date.parse("2026-09-29T12:01:00.000Z")),
    { level: "warning", label: "Zbývá 23 h" },
  );
});

test("switches to a detailed critical countdown below four hours", () => {
  assert.deepEqual(
    pickupUrgency(parcel(), Date.parse("2026-09-30T08:01:00.000Z")),
    { level: "critical", label: "Zbývá 3 h 59 min" },
  );
  assert.deepEqual(
    pickupUrgency(parcel(), Date.parse("2026-09-30T11:18:00.000Z")),
    { level: "critical", label: "Zbývá 42 min" },
  );
});

test("hides urgency for expired, collected, outgoing, and unknown deadlines", () => {
  const now = Date.parse("2026-09-30T13:00:00.000Z");
  assert.equal(pickupUrgency(parcel(), now), null);
  assert.equal(pickupUrgency(parcel({ status: "collected" }), now), null);
  assert.equal(
    pickupUrgency(
      parcel({ direction: "outgoing" }),
      Date.parse("2026-09-30T10:00:00.000Z"),
    ),
    null,
  );
  assert.equal(pickupUrgency(parcel({ deadline: null }), now), null);
});

test("date-only deadlines count down to the end of the stated day", () => {
  const p = parcel({
    deadline: "2026-09-30T07:00:00.000Z",
    deadlinePrecision: "date",
  });
  assert.equal(effectiveDeadline(p), Date.parse("2026-09-30T22:00:00.000Z"));
  assert.deepEqual(pickupUrgency(p, Date.parse("2026-09-30T19:30:00.000Z")), {
    level: "critical",
    label: "Zbývá 2 h 30 min",
  });
});
