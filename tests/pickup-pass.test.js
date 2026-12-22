import test from "node:test";
import assert from "node:assert/strict";
import { displayCode, passDeadline, sameStop } from "../src/pickup-pass.js";
import { demoParcels } from "../server/demo.js";

test("only group six-digit pickup codes, preserving leading zeroes", () => {
  assert.equal(displayCode("001234"), "001 234");
  for (const value of ["A01234", "00123", "000123456", "AB-00"]) {
    assert.equal(displayCode(value), value);
  }
});

test("show today's deadline in Prague even across UTC midnight", () => {
  const now = Date.parse("2026-07-14T22:30:00Z");
  const deadline = "2026-07-15T16:00:00Z";
  assert.equal(
    passDeadline({ deadline, deadlinePrecision: "time" }, now),
    "Dnes do 18:00",
  );
});

test("never turn the 09:00 scheduling anchor into a pickup time", () => {
  const parcel = {
    deadline: "2026-12-23T08:00:00Z",
    deadlinePrecision: "date",
  };
  assert.equal(
    passDeadline(parcel, Date.parse("2026-12-22T10:00:00Z")),
    "23. 12.",
  );
  assert.equal(
    passDeadline(parcel, Date.parse("2026-12-23T10:00:00Z")),
    "Dnes",
  );
  for (const deadline of [null, undefined, "invalid"]) {
    assert.equal(passDeadline({ deadline }, Date.now()), "Termín neznámý");
  }
});

test("the demo has two lockers at one stop and a separate pickup", () => {
  const [first, second, third] = demoParcels();
  assert.equal(sameStop(first, second), true);
  assert.equal(sameStop(second, third), false);
  assert.equal(sameStop({}, {}), false);
});
