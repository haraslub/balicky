import test from "node:test";
import assert from "node:assert/strict";
import { parseParcelEmail } from "../server/parser.js";
import { ownerFromEmail } from "../server/family.js";
import { createStore } from "../server/store.js";
const input = {
  from: "info@brainmarket.cz",
  subject: "Vaše zásilka byla odeslána",
  text: "Číslo zásilky: BM123456789\nZásilka byla odeslána.",
  receivedAt: "2026-09-19T08:00:00Z",
};
test("general shop shipping notices identify merchant separately from unknown carrier", () => {
  const p = parseParcelEmail(input);
  assert.equal(p.source, "Brain Market");
  assert.equal(p.carrier, "Neznámý dopravce");
  assert.equal(p.status, "in_transit");
  assert.equal(
    parseParcelEmail({
      ...input,
      subject: "Potvrzení objednávky",
      text: "Děkujeme za objednávku. Balík brzy připravíme.",
    }),
    null,
  );
  const carrier = parseParcelEmail({
    ...input,
    from: "info@ppl.cz",
    text: input.text + "\nObchod: Brain Market",
  });
  assert.equal(carrier.carrier, "PPL");
  assert.equal(carrier.source, "Brain Market");
  const vinted = parseParcelEmail({
    ...input,
    from: "info@vinted.cz",
    text: input.text + "\nPPL",
  });
  assert.equal(vinted.source, "Vinted");
  assert.equal(vinted.carrier, "PPL");
});
test("family matching is explicit and ambiguous recipients stay unassigned", () => {
  const members = [
    { name: "One", emails: ["one@example.com"] },
    { name: "Two", emails: ["two@example.com"] },
  ];
  assert.equal(
    ownerFromEmail({ recipientEmails: ["ONE@example.com"] }, members),
    "One",
  );
  assert.equal(
    ownerFromEmail(
      { recipientEmails: ["one@example.com", "two@example.com"] },
      members,
    ),
    null,
  );
  assert.equal(ownerFromEmail({}, members), null);
});
test("family edits survive carrier updates and shared pickup can be undone", () => {
  const store = createStore(":memory:");
  try {
    const event = {
      ...parseParcelEmail(input),
      carrier: "PPL",
      status: "ready",
      owner: "One",
    };
    const { parcel } = store.ingest(event);
    store.updateDetails(parcel.id, {
      owner: "Two",
      source: "My shop",
      collected: true,
    });
    store.ingest({
      ...event,
      fingerprint: "next",
      receivedAt: "2026-09-19T09:00:00Z",
      status: "in_transit",
    });
    let p = store.list()[0];
    assert.equal(p.owner, "Two");
    assert.equal(p.source, "My shop");
    assert.equal(p.status, "collected");
    store.updateDetails(parcel.id, { collected: false });
    p = store.list()[0];
    assert.equal(p.status, "ready");
    assert.equal(p.manualPickup, null);
  } finally {
    store.close();
  }
});
