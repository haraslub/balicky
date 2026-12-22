import test from "node:test";
import assert from "node:assert/strict";
import { parseParcelEmail } from "../server/parser.js";
import { createStore } from "../server/store.js";
const wrap = (from, subject, text, date = "17. 9. 2026 8:25:01") => ({
  from: "family@example.com",
  subject: "Fwd: " + subject,
  receivedAt: "2026-09-19T10:00:00Z",
  text: `---------- Původní e‑mail ----------\nOd: ${from}\nKomu: family@example.com\nDatum: ${date}\nPředmět: ${subject}\n${text}`,
});
test("Seznam forwarding preserves original date and splits Packeta HTML numbers correctly", () => {
  const p = parseParcelEmail(
    wrap(
      "shipping@relay.vinted.com",
      "Vaše zásilka je připravena k vyzvednutí",
      "Vinted Zásilkovna\nČíslo zásilky Z 123 4567 890\nZásilku vyzvednete pomocí mobilní aplikace nebo kódu:\n\n1\t 2\t 3\t 4\t 5\t 6\nZ-BOX Testov, Hlavní 12\nK vyzvednutí do 20.9.2026 23:59",
    ),
  );
  assert.equal(p.tracking, "Z1234567890");
  assert.equal(p.pickupCode, "123456");
  assert.equal(p.receivedAt, "2026-09-17T06:25:01.000Z");
  assert.equal(p.deadline, "2026-09-20T21:59:00.000Z");
  assert.equal(p.source, "Vinted");
  assert.equal(p.location, "Z-BOX Testov, Hlavní 12");
});
test("historical completion wins regardless of forward order and older posting establishes direction", () => {
  const s = createStore(":memory:");
  try {
    const old = wrap(
      "noreply@gls-czech.com",
      "GLS - PIN kód pro bezštítkové odeslání balíku",
      "Číslo balíku: 1234567890\nPIN kód pro označení vašeho balíku je 12345.",
      "10. 9. 2026 8:00:00",
    );
    const last = wrap(
      "noreply@gls-czech.com",
      "GLS - Doručili jsme váš balík",
      "Číslo balíku: 1234567890\nDne 12.09.2026 jsme vám doručili balík.",
      "12. 9. 2026 11:00:00",
    );
    s.ingest(parseParcelEmail(last));
    s.ingest(parseParcelEmail(old));
    const p = s.list()[0];
    assert.equal(s.list().length, 1);
    assert.equal(p.status, "collected");
    assert.equal(p.direction, "outgoing");
    assert.equal(p.lastEventAt, "2026-09-12T09:00:00.000Z");
    assert.equal(p.pickupCode, "12345");
  } finally {
    s.close();
  }
});
test("carrier handoff and future return warnings are not completion or return", () => {
  const p = parseParcelEmail(
    wrap(
      "support@ppl.cz",
      "PPL – Vaše zásilka na Vás stále čeká ve výdejním místě",
      "Číslo zásilky: 1234567890\nPIN pro převzetí zásilky: 123456\nZásilku si prosím vyzvedněte do 20.09.2026 12:30. Poté bude zásilka vrácena odesílateli.",
    ),
  );
  assert.equal(p.status, "ready");
  assert.equal(p.pickupCode, "123456");
  assert.equal(p.deadline, "2026-09-20T10:30:00.000Z");
  const g = parseParcelEmail(
    wrap(
      "noreply@gls-czech.com",
      "GLS - Převzetí balíku č. 1234567890 ve výdejním místě",
      "Potvrzujeme převzetí vašeho balíku 1234567890 do přepravy.",
    ),
  );
  assert.equal(g.status, "in_transit");
});
test("Balikovna completion and comma-separated expiry, DHL waybill and final delivery", () => {
  const ready = parseParcelEmail(
    wrap(
      "balikovna@balikovna.cz",
      "Balík už na Vás čeká",
      "Číslo balíku: NB0123456789E\nBalík uložen: do 31. 8. 2026, 07:00 hod., poté ho vrátíme odesílateli\nKód pro vyzvednutí: a1b2c3",
      "28. 8. 2026 8:00:00",
    ),
  );
  assert.equal(ready.status, "ready");
  assert.equal(ready.deadline, "2026-08-31T05:00:00.000Z");
  assert.equal(
    parseParcelEmail(
      wrap(
        "balikovna@balikovna.cz",
        "Potvrzení o převzetí balíku NB0123456789E",
        "Nyní je balík ve Vašich rukou.",
      ),
    ).status,
    "collected",
  );
  const d = parseParcelEmail(
    wrap(
      "NoReply.ODD@dhl.com",
      "DHL On Demand Delivery",
      "Vaše zásilka DHL Express s nákladovým listem č. 1234567890 byla doručena.",
      "13. 8. 2026 10:36:00",
    ),
  );
  assert.equal(d.carrier, "DHL");
  assert.equal(d.tracking, "1234567890");
  assert.equal(d.status, "collected");
});
test("DPD future pickup wording stays transit and actual relocated box exposes its deadline and code", () => {
  const p = parseParcelEmail(
    wrap(
      "noreply@dpd.cz",
      "Váš balíček už vezeme do výdejního boxu",
      "Váš balík 01234567890123 jsme vyzvedli u odesílatele Test Shop a vezeme ho do výdejního místa. Dáme vám vědět, až bude připravený k vyzvednutí.",
    ),
  );
  assert.equal(p.status, "in_transit");
  assert.equal(p.source, "Test Shop");
  const r = parseParcelEmail(
    wrap(
      "noreply@dpd.cz",
      "Váš balík je připraven ve výdejním boxu",
      "Váš balík 01234567890123 jsme z kapacitních důvodů doručili na jiné výdejní místo:\nDPD_box Testov, Hlavní 12\nKód pro otevření schránky: 123456\nPro balík se prosíme zastavte do 04.09.2026 12:09",
    ),
  );
  assert.equal(r.status, "ready");
  assert.equal(r.pickupCode, "123456");
  assert.equal(r.location, "DPD_box Testov, Hlavní 12");
  assert.equal(r.deadline, "2026-09-04T10:09:00.000Z");
});

test("DPD standard pickup notice without expiry is visible and later email merges with supplied evidence", () => {
  const input = {
    from: "DPD",
    subject: "Oznámení o vyzvednutí",
    text: "Dobrý den,\nváš balík 01234567890123 je připravený k vyzvednutí na výdejním místě:\nDPD_box Testov Hlavní, Hlavní 12/3,Testov,12345\nKód pro otevření schránky: 123456",
    receivedAt: "2026-11-16T12:00:00Z",
  };
  const parsed = parseParcelEmail(input);
  assert.equal(parsed.carrier, "DPD");
  assert.equal(parsed.tracking, "01234567890123");
  assert.equal(parsed.status, "ready");
  assert.equal(parsed.direction, "incoming");
  assert.equal(parsed.pickupCode, "123456");
  assert.equal(parsed.location, "DPD_box Testov Hlavní, Hlavní 12/3,Testov,12345");
  assert.equal(parsed.deadline, null);
  const store = createStore(":memory:");
  try {
    const supplied = store.ingest({ ...parsed, kind: "user_message" }).parcel;
    assert.equal(supplied.status, "ready");
    assert.equal(supplied.archived, false);
    const mail = parseParcelEmail({
      ...input,
      from: "noreply@dpd.cz",
      subject: "Váš balík je připraven ve výdejním boxu",
      receivedAt: "2026-11-16T13:00:00Z",
    });
    assert.equal(store.ingest(mail).parcel.id, supplied.id);
    assert.equal(store.list().length, 1);
    assert.equal(store.messages(supplied.id).length, 2);
  } finally {
    store.db.close();
  }
});
