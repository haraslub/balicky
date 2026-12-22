import test from "node:test";
import assert from "node:assert/strict";
import { reviewIssues, statusEvidence } from "../src/parcel-review.js";
test("missing details and expired deadline require checking, never imply pickup", () => {
  const p = {
    status: "ready",
    direction: "incoming",
    deadline: "2026-01-01T12:00:00Z",
    deadlinePrecision: "time",
  };
  assert.equal(reviewIssues(p, Date.parse("2026-01-02")).length, 3);
  assert.equal(p.status, "ready");
  assert.deepEqual(reviewIssues({ ...p, status: "collected" }), []);
});
test("status evidence selects confirmation, not newer transit mail; manual pickup stays explicit", () => {
  const messages = [
    { status: "collected", receivedAt: "2026-01-01", subject: "Collected" },
    { status: "in_transit", receivedAt: "2026-01-02", subject: "Transit" },
  ];
  assert.equal(
    statusEvidence({ status: "collected" }, messages).subject,
    "Collected",
  );
  assert.equal(
    statusEvidence(
      { status: "collected", manualPickup: { at: "2026-01-03" } },
      messages,
    ).kind,
    "manual",
  );
  assert.equal(
    statusEvidence({ status: "returned" }, messages).kind,
    "unknown",
  );
});
test("user-supplied pickup notice is not presented as email confirmation", () => {
  assert.equal(
    statusEvidence({ status: "ready" }, [
      { status: "ready", kind: "user_message", receivedAt: "2026-10-09" },
    ]).kind,
    "user_message",
  );
});
