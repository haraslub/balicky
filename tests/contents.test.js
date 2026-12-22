import test from "node:test";
import assert from "node:assert/strict";
import { applyParcelEvent } from "../server/parcel-state.js";

test("verified order contents and uncertainty survive fresh and backfilled carrier events", () => {
  const contents = {
    summary: "Party supplies",
    items: ["Balloon", "Plates"],
    evidence: "Order confirmation matching the shipment order number",
    note: "Partial refund; final packed contents may differ",
  };
  const parcel = {
    id: "test",
    title: "New parcel",
    status: "ready",
    direction: "incoming",
    lastEventAt: "2026-10-01T10:00:00Z",
    contents,
  };
  for (const receivedAt of ["2026-10-02T10:00:00Z", "2026-09-30T10:00:00Z"]) {
    const updated = applyParcelEvent(parcel, {
      receivedAt,
      status: "ready",
      title: "Generic carrier notice",
    });
    assert.deepEqual(updated.contents, contents);
    assert.equal(updated.title, parcel.title);
  }
  const collected = applyParcelEvent(parcel, {
    receivedAt: "2026-10-03T10:00:00Z",
    status: "collected",
  });
  assert.equal(collected.status, "collected");
  assert.deepEqual(collected.contents, contents);
});
