import test from "node:test";
import assert from "node:assert/strict";
import { parseParcelEmail } from "../server/parser.js";
import { createStore } from "../server/store.js";

test("AlzaBox prose exposes clean location and address without link brackets", () => {
  const parsed = parseParcelEmail({
    from: "sluzebnicek@alza.cz",
    subject: "Připraveno v AlzaBoxu / Obj. č. 9000000002",
    receivedAt: "2026-10-01T05:00:00Z",
    text: "Vaše objednávka 9000000002 [https://www.alza.cz/order] právě dorazila do AlzaBoxu - Testov - Ukázková (Čerpací stanice) [https://www.alza.cz/box] na adrese Ukázková 101/2, Testov [https://maps.example/box] (mapa/navigace [https://maps.example/box])\nFakturu stáhněte po vyzvednutí.",
  });
  assert.equal(
    parsed.location,
    "AlzaBox – Testov - Ukázková (Čerpací stanice), Ukázková 101/2, Testov",
  );
});

test("Alza table headings and spaced pickup digits are parsed without capturing headings", () => {
  const base = {
    from: "sluzebnicek@alza.cz",
    subject: "Připraveno v AlzaBoxu / Obj. č. 9000000002",
    receivedAt: "2026-10-01T05:00:00Z",
  };
  const parsed = parseParcelEmail({
    ...base,
    text: "Kód\u00a0pro\u00a0vyzvednutí   Částka\u00a0k\u00a0úhradě   K\u00a0vyzvednutí\u00a0do    123 456   Uhrazeno   Pátku 2.10. 23:59",
  });
  assert.equal(parsed.pickupCode, "123456");
  assert.equal(
    parseParcelEmail({
      ...base,
      text: "Kód pro vyzvednutí Částka k úhradě K vyzvednutí do Uhrazeno",
    }).pickupCode,
    null,
  );
});

test("Alza order and AlzaBox notice update one owned parcel without treating order number as carrier tracking", () => {
  const store = createStore(":memory:");
  const base = {
    from: "Alza.cz <noreply@alza.cz>",
    recipientEmails: ["owner@example.test"],
  };
  const processing = parseParcelEmail({
    ...base,
    subject: "Už to chystáme. / Obj. č. 9000000001",
    text: "Platbu jsme přijali.",
    receivedAt: "2026-09-24T19:28:00Z",
  });
  const ready = parseParcelEmail({
    ...base,
    subject: "Připraveno v AlzaBoxu / Obj. č. 9000000001",
    text: "Kód pro vyzvednutí: 123456",
    receivedAt: "2026-09-25T13:16:00Z",
  });
  assert.equal(processing?.status, "in_transit");
  assert.equal(ready?.status, "ready");
  assert.equal(ready?.orderNumber, "9000000001");
  assert.equal(ready?.pickupCode, "123456");
  store.ingest(processing);
  store.ingest(ready);
  assert.equal(store.list().length, 1);
  assert.equal(store.list()[0].status, "ready");
  assert.equal(
    parseParcelEmail({
      ...base,
      subject: "Alza dny – sleva",
      text: "Akce",
      receivedAt: "2026-09-25T13:16:00Z",
    }),
    null,
  );
  store.close();
});
