import test from "node:test";
import assert from "node:assert/strict";
import { scopeForEmail, canViewParcel } from "../server/scope.js";

test("owner sees all parcels; Alex sees only parcels explicitly assigned to her", () => {
  const family = [
    { name: "Alex", emails: ["alias@example.test", "member@example.test"] },
    { name: "Sam", emails: ["owner@example.test"] },
  ];
  const owner = scopeForEmail(
    "owner@example.test",
    "owner@example.test",
    family,
  );
  const alex = scopeForEmail(
    "member@example.test",
    "owner@example.test",
    family,
  );
  const unknown = scopeForEmail(
    "other@example.com",
    "owner@example.test",
    family,
  );
  for (const parcel of [{ owner: "Alex" }, { owner: "Sam" }, { owner: null }])
    assert.equal(canViewParcel(owner, parcel), true);
  assert.equal(canViewParcel(alex, { owner: "Alex" }), true);
  assert.equal(canViewParcel(alex, { owner: "Sam" }), false);
  assert.equal(canViewParcel(alex, { owner: null }), false);
  assert.equal(canViewParcel(unknown, { owner: "Alex" }), false);
});

test("explicit sharing grants only the selected family member visibility", () => {
  assert.equal(
    canViewParcel(
      { admin: false, owner: "Alex" },
      { owner: "Sam", sharedWith: ["Alex"] },
    ),
    true,
  );
  assert.equal(
    canViewParcel(
      { admin: false, owner: "Other" },
      { owner: "Sam", sharedWith: ["Alex"] },
    ),
    false,
  );
  assert.equal(
    canViewParcel(
      { admin: false, owner: "Alex" },
      { owner: "Sam", sharedWith: [] },
    ),
    false,
  );
});
