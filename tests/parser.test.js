import test from "node:test";
import assert from "node:assert/strict";
import {
  parseParcelEmail,
  extractDeadline,
  pragueTime,
} from "../server/parser.js";
import { parseRawEmail } from "../server/mail.js";
const receivedAt = "2026-09-18T10:00:00.000Z";
const email = (text, extra = {}) =>
  parseParcelEmail({
    from: "info@zasilkovna.cz",
    subject: "Zásilka připravena k vyzvednutí",
    text,
    receivedAt,
    ...extra,
  });
test("extracts Czech pickup, ID, code, location and exact Prague time", () => {
  const p = email(
    "Číslo zásilky: Z1234567890\nVyzvedněte do 20. 9. 2026 v 18:30.\nKód pro vyzvednutí: 123456\nVýdejní místo: Z-BOX, Hlavní 1, Testov",
  );
  assert.equal(p.carrier, "Zásilkovna");
  assert.equal(p.tracking, "Z1234567890");
  assert.equal(p.status, "ready");
  assert.equal(p.pickupCode, "123456");
  assert.equal(p.location, "Z-BOX, Hlavní 1, Testov");
  assert.equal(p.deadline, "2026-09-20T16:30:00.000Z");
  assert.equal(p.reviewReasons.length, 0);
});
test("extracts a Zásilkovna code split across HTML layout lines", () => {
  const p = email(
    "Číslo zásilky Z 123 4567 890\nVaše zásilka je připravena k vyzvednutí.\nZásilku vyzvednete pomocí\nmobilní aplikace\nnebo\nkódu:\n1\n2\n3\n4\n5\n6\nA teď hurá k Z-BOXu.",
  );
  assert.equal(p.status, "ready");
  assert.equal(p.tracking, "Z1234567890");
  assert.equal(p.pickupCode, "123456");
});
test("carrier identification across main Czech networks", () => {
  for (const [from, carrier] of [
    ["info@ppl.cz", "PPL"],
    ["info@gls-czech.com", "GLS"],
    ["info@dpd.cz", "DPD"],
    ["info@balikovna.cz", "Balíkovna"],
    ["info@allegro.cz", "Allegro One"],
  ])
    assert.equal(email("Číslo zásilky: 1234567890", { from }).carrier, carrier);
});
test("does not turn an unrelated date into a deadline", () => {
  const p = email("Číslo zásilky: Z1234567890\nObjednáno 20. 9. 2026 v 18:30.");
  assert.equal(p.deadline, null);
  assert.ok(p.reviewReasons.some((r) => r.includes("termín")));
});
test("rejects invalid and ambiguous deadlines", () => {
  assert.equal(
    extractDeadline("Vyzvedněte do 31. 2. 2026 v 10:00.", receivedAt),
    null,
  );
  assert.equal(
    extractDeadline(
      "Vyzvedněte do 20. 9. 2026 v 10:00.\nVyzvedněte do 21. 9. 2026 v 10:00.",
      receivedAt,
    ),
    null,
  );
});
test("retains date-only precision and resolves relative dates from email receipt", () => {
  assert.equal(
    extractDeadline("Odešlete do 21. 9. 2026.", receivedAt).precision,
    "date",
  );
  assert.equal(
    extractDeadline("Vyzvedněte do zítra v 17:00.", receivedAt).at,
    "2026-09-19T15:00:00.000Z",
  );
});
test("handles year rollover and Prague daylight savings", () => {
  assert.equal(
    extractDeadline("Vyzvedněte do 2. 1. v 12:00.", "2026-12-30T10:00:00Z").at,
    "2027-01-02T11:00:00.000Z",
  );
  assert.equal(pragueTime(2026, 1, 20, 18, 0), "2026-01-20T17:00:00.000Z");
  assert.equal(pragueTime(2026, 7, 20, 18, 0), "2026-07-20T16:00:00.000Z");
});
test("Vinted sale is outgoing and never fabricates an ID or deadline", () => {
  const p = email(
    "Právě jste prodali předmět. Odešlete balíček. Předmět: Dětská bunda",
    { from: "no-reply@vinted.cz", subject: "Prodali jste předmět" },
  );
  assert.equal(p.direction, "outgoing");
  assert.equal(p.status, "to_send");
  assert.equal(p.tracking, null);
  assert.equal(p.deadline, null);
  assert.equal(p.reviewReasons.length, 2);
});
test("pickup completion differs from ready for pickup", () => {
  const p = email("Vaše zásilka byla vyzvednuta. Číslo zásilky: Z1234567890", {
    subject: "Zásilka byla vyzvednuta",
  });
  assert.equal(p.status, "collected");
});
test("Vinted completion is a title-only event, not a fabricated shipment", () => {
  const p = parseParcelEmail({
    from: "Parta Vinted <no-reply@vinted.cz>",
    subject: "Objednávka byla dokončena",
    text: "Kupující potvrdil/a, že předmět Tři barevné tužky v pořádku dorazil. Č. transakce: #90000000001",
    receivedAt,
  });
  assert.equal(p.kind, "vinted_completion");
  assert.equal(p.completionTitle, "tri barevne tuzky");
  assert.equal(p.tracking, undefined);
});
test("ignores unrelated mail and marketing", () => {
  assert.equal(
    parseParcelEmail({
      from: "person@example.com",
      subject: "Hello",
      text: "Coffee tomorrow?",
      receivedAt,
    }),
    null,
  );
  assert.equal(
    parseParcelEmail({
      from: "news@ppl.cz",
      subject: "Novinky",
      text: "Nová aplikace pro vás",
      receivedAt,
    }),
    null,
  );
});
test("reads MIME encoded Czech content", async () => {
  const raw = Buffer.from(
    "From: PPL <info@ppl.cz>\r\nSubject: Zasilka\r\nDate: Fri, 18 Sep 2026 12:00:00 +0200\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" +
      Buffer.from(
        "Číslo zásilky: 1234567890\nZásilka připravena k vyzvednutí. Vyzvedněte do 20. 9. 2026 v 18:00.",
      ).toString("base64"),
  );
  const p = await parseRawEmail(raw, new Date(receivedAt));
  assert.equal(p.carrier, "PPL");
  assert.equal(p.status, "ready");
  assert.equal(p.deadline, "2026-09-20T16:00:00.000Z");
});

test("Packeta sender handover is outgoing transit, distinct from recipient mail", () => {
  const p = email(
    "Zásilkovna: zásilka číslo Z 123 4567 890 byla převzata do přepravy a bude doručována zvolenému příjemci.",
    {
      subject: "Zásilka byla převzata do dopravy",
      from: "shipping@relay.vinted.com",
    },
  );
  assert.equal(p.direction, "outgoing");
  assert.equal(p.status, "in_transit");
  assert.equal(p.tracking, "Z1234567890");
  const incoming = email("Zásilka číslo Z1234567890 byla přijata k přepravě.", {
    subject: "Vaše zásilka byla přijata k přepravě",
  });
  assert.equal(incoming.direction, "incoming");
  assert.equal(incoming.status, "in_transit");
});

test("PPL acceptance mentioning a future pickup email remains in transit", () => {
  const parcel = parseParcelEmail({
    from: "support@ppl.cz",
    subject: "PPL – Převzali jsme Vaši zásilku",
    text: "Číslo zásilky: 90000000002\nPřevzali jsme zásilku, kterou Vám budeme doručovat. Přijde Vám SMS a e-mail s informací, že je zásilka připravena k vyzvednutí.",
    receivedAt: "2026-09-25T12:30:00Z",
  });
  assert.equal(parcel.status, "in_transit");
});

test("Packeta sending and carrier updates share canonical tracking identity", () => {
  const sending = parseParcelEmail({
    from: "no-reply@vinted.cz",
    subject: "Kód pro odeslání předmětu „Test“",
    text: "Zásilkovna\nČíslo zásilky: 1234567890",
    receivedAt: "2026-09-23T09:00:00Z",
  });
  assert.equal(sending.tracking, "Z1234567890");
  assert.equal(sending.direction, "outgoing");
  assert.equal(sending.status, "to_send");
  const transit = parseParcelEmail({
    from: "noreply@zasilkovna.cz",
    subject: "Vaše zásilka byla přijata k přepravě",
    text: "Číslo zásilky Z 123 4567 890\nAž bude zásilka připravena k vyzvednutí, dáme vám vědět.",
    receivedAt: "2026-09-24T09:00:00Z",
  });
  assert.equal(transit.tracking, sending.tracking);
  assert.equal(transit.status, "in_transit");
});
test("compact Packeta pickup notice extracts password, point and hours without inventing expiry", () => {
  for (const text of [
    "Pripraveno k vydeji! Heslo AB12C. Zasilka Z1234567890.Po-Pa 10:00-11:30, 12:30-16:30. Ocni optika Test, Testov, Testova 15.",
    "Připraveno k výdeji! Heslo AB12C. Zásilka Z1234567890. Po-Pá 10:00-11:30, 12:30-16:30. Oční optika Test, Testov, Testová 15.",
  ]) {
    const p = parseParcelEmail({
      from: "family@example.com",
      subject: "Forwarded notice",
      text,
      receivedAt,
    });
    assert.equal(p.carrier, "Zásilkovna");
    assert.equal(p.tracking, "Z1234567890");
    assert.equal(p.status, "ready");
    assert.equal(p.pickupCode, "AB12C");
    assert.match(p.location, /optika Test/);
    assert.match(p.openingHours, /10:00-11:30, 12:30-16:30/);
    assert.equal(p.deadline, null);
  }
});
test("bare unrelated passwords do not become parcel pickup codes", () => {
  const p = email(
    "Číslo zásilky Z1234567890\nHeslo ABCDE. Přihlašte se ke svému účtu.",
  );
  assert.equal(p.pickupCode, null);
  assert.equal(
    parseParcelEmail({
      from: "family@example.com",
      subject: "Account",
      text: "Heslo ABCDE. Reference Z1234567890.",
    }),
    null,
  );
});
test("Packeta counter pickup email extracts merchant, password, address and named-month deadline", () => {
  const p = email(
    "Vaše zásilka číslo Z 123 4567 890 od odesilatele TestShop [ je pro vás připravena na výdejním místě.\nHeslo pro vydání zásilky je AB12C.\nZásilku si můžete vyzvednout nejpozději dne 15. října.\nAdresa:\nOční optika Test\nTestová 15\n123 45 Testov\nOtevírací doba:\nPo–Pá 10:00–11:30, 12:30–16:30\n28.10.2026 Uzavřeno",
    {
      subject: "Zásilka je připravena k výdeji",
      receivedAt: "2026-10-08T07:40:00Z",
    },
  );
  assert.equal(p.status, "ready");
  assert.equal(p.source, "TestShop");
  assert.equal(p.pickupCode, "AB12C");
  assert.equal(p.location, "Oční optika Test, Testová 15, 123 45 Testov");
  assert.match(p.openingHours, /Po–Pá/);
  assert.equal(p.deadline, "2026-10-15T07:00:00.000Z");
  assert.equal(p.deadlinePrecision, "date");
  assert.equal(
    extractDeadline("Otevírací doba: 28. října zavřeno.", "2026-10-08"),
    null,
  );
  assert.equal(
    extractDeadline("Vyzvedněte nejpozději dne 31. února.", "2026-02-01"),
    null,
  );
});

test("negated delivery and locker arrival never count as collection", () => {
  const notice = (text) =>
    email("Číslo zásilky: 1234567890\n" + text, {
      from: "info@ppl.cz",
      subject: "Informace o zásilce",
    });
  for (const text of [
    "Zásilka nebyla vyzvednuta.",
    "Zásilka nebyla doručena.",
    "Balík nebyl vyzvednut.",
    "Neúspěšně vyzvednuto.",
    "Zásilka nebyla předána příjemci.",
    "Zásilka nebyla úspěšně vyzvednuta.",
    "Parcel was not collected by the recipient.",
  ])
    assert.equal(notice(text).status, "unknown", text);
  for (const text of [
    "Zásilka byla doručena do Z-BOXu. Vyzvedněte do 20. 9. 2026.",
    "Doručili jsme vám zásilku na výdejní místo.",
    "Zásilka byla doručena do výdejního místa. Vyzvedněte do 20. 9. 2026.",
    "Parcel has been delivered to the locker.",
  ])
    assert.equal(notice(text).status, "ready", text);
  assert.equal(notice("Zásilka byla doručena příjemci.").status, "collected");
});

test("an exact deadline refines only a matching Prague date", () => {
  const summary = "K vyzvednutí do 15. 10.";
  const detail = "Uloženo do 15. 10. 2026 18:00.";
  for (const text of [summary + "\n" + detail, detail + "\n" + summary]) {
    const deadline = extractDeadline(text, receivedAt);
    assert.equal(deadline.precision, "time");
    assert.equal(deadline.at, "2026-10-15T16:00:00.000Z");
    assert.match(deadline.evidence, /18:00/);
  }
  for (const other of [
    "Vyzvedněte do 16. 10.",
    "Vyzvedněte do 15. 10. 2026 v 09:00.",
  ])
    assert.equal(extractDeadline(other + "\n" + detail, receivedAt), null);
});

test("labeled tracking takes precedence over incidental digits and Czech prepositions", () => {
  for (const phone of ["z 123 456 789", "Z 123 456 789"]) {
    assert.equal(
      email("Volání " + phone + "\nČíslo zásilky: 9876543210", {
        from: "info@ppl.cz",
      }).tracking,
      "9876543210",
    );
  }
  assert.equal(email("Volání z 123 456 789").tracking, null);
});

test("ordinary English we do is distinct from the WE|DO carrier brand", () => {
  const notice = (text) =>
    email("Tracking number: AB123456789\n" + text, {
      from: "shop@example.test",
      subject: "Your shipment has been shipped",
    });
  assert.equal(notice("We do our best.").carrier, "Neznámý dopravce");
  assert.equal(notice("WE|DO").carrier, "Allegro One");
  assert.equal(notice("WEDO").carrier, "Allegro One");
});

test("Allegro tracking labels may wrap the brand and shipment ID onto separate lines", () => {
  for (const separator of [" ", "\n"]) {
    const notice = email("Číslo zásilky\nAllegro" + separator + "DEMO1234CZ", {
      from: "info@allegro.cz",
      subject: "Zásilka čeká na vyzvednutí",
    });
    assert.equal(notice.tracking, "DEMO1234CZ");
  }
  assert.equal(email("Číslo zásilky\nAllegro\nSledovat").tracking, null);
});
