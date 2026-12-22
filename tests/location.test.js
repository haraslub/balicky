import test from "node:test";
import assert from "node:assert/strict";
import { pickupPlace } from "../src/location.js";
test("different carrier boxes at the same street address share one pickup place", () => {
  const locations = [
    "AlzaBox – Testov - Ukázková (Čerpací stanice), Ukázková 101/2, Testov",
    "PBOX TST Ukázková (UKÁZKA) , Ukázková 101/2, 12345 Testov Mapa: Pro zobrazení mapy klikněte zde [ Otevírací doba:",
    "box - Testov AlzaBox Čerpací stanice, Ukázková 101/2, 12345, Testov [ Zjistěte více [",
    "DPD_box Testov Ukázková (ČS), Ukázková 101/2,Testov,12345",
  ];
  for (const location of locations) {
    assert.equal(pickupPlace(location).key, pickupPlace(locations[0]).key);
    assert.equal(pickupPlace(location).label, "Ukázková 101/2, Testov");
  }
  assert.notEqual(
    pickupPlace("Box, Ukázková 102/2, Testov").key,
    pickupPlace(locations[0]).key,
  );
  assert.notEqual(
    pickupPlace("Box, Ukázková 101/2, Praha").key,
    pickupPlace(locations[0]).key,
  );
});
test("unknown addresses remain separate; missing location stays missing", () => {
  assert.equal(pickupPlace(null), null);
  assert.notEqual(
    pickupPlace("Z-BOX Testov u Řeky, Hlavní 1").key,
    pickupPlace("Z-BOX Testov u Řeky, Testov 2 (u dětského hřiště)").key,
  );
});
