import { pragueTime } from "./parser.js";
export function demoParcels() {
  const now = new Date();
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en", {
      timeZone: "Europe/Prague",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    })
      .formatToParts(now)
      .filter((x) => x.type !== "literal")
      .map((x) => [x.type, Number(x.value)]),
  );
  const at = (offset, hour = 18) => {
    const d = new Date(
      Date.UTC(parts.year, parts.month - 1, parts.day + offset),
    );
    return pragueTime(
      d.getUTCFullYear(),
      d.getUTCMonth() + 1,
      d.getUTCDate(),
      hour,
      0,
    );
  };
  const firstDay = Date.parse(at(0)) <= now.getTime() ? 1 : 0;
  return [
    {
      id: "demo-1",
      source: "Vinted",
      owner: "Jana",
      carrier: "Zásilkovna",
      title: "Lněná košile",
      tracking: "Z0000000001",
      direction: "incoming",
      status: "ready",
      deadline: at(firstDay),
      deadlinePrecision: "time",
      location: "Z-BOX, Korunní 12, Praha",
      pickupCode: "482619",
    },
    {
      id: "demo-2",
      source: "Alza",
      owner: "Petr",
      carrier: "PPL",
      title: "Knížky na víkend",
      tracking: "00000000002",
      direction: "incoming",
      status: "ready",
      deadline: at(firstDay + 1, 9),
      deadlinePrecision: "date",
      location: "AlzaBox, Korunní 12, Praha",
      pickupCode: "315702",
    },
    {
      id: "demo-6",
      source: "Knihy Dobrovský",
      owner: "Jana",
      carrier: "PPL",
      title: "Kuchařka",
      tracking: "00000000006",
      direction: "incoming",
      status: "ready",
      deadline: at(firstDay + 1, 9),
      deadlinePrecision: "date",
      location: "PPL Parcelbox, Lužická 8, Praha",
      pickupCode: "904381",
    },
    {
      id: "demo-3",
      source: "Alza",
      owner: "Jana",
      carrier: "Balíkovna",
      title: "Dětská bunda",
      tracking: "DEMO000003CZ",
      direction: "outgoing",
      status: "to_send",
      deadline: at(1, 9),
      deadlinePrecision: "date",
      location: null,
      pickupCode: null,
    },
    {
      id: "demo-4",
      source: "Vinted",
      owner: "Jana",
      carrier: "GLS",
      title: "Keramický hrnek",
      tracking: "00000000004",
      direction: "incoming",
      status: "in_transit",
      deadline: null,
      location: null,
      pickupCode: null,
    },
    {
      id: "demo-5",
      source: "Decathlon",
      owner: "Petr",
      carrier: "DPD",
      title: "Tenisky",
      tracking: "00000000000005",
      direction: "incoming",
      status: "in_transit",
      deadline: null,
      location: null,
      pickupCode: null,
    },
  ].map((p) => ({
    ...p,
    lastEventAt: now.toISOString(),
    sourceSubject: "Ukázkový e-mail — smyšlená zásilka",
    reviewReasons: [],
    archived: false,
  }));
}
