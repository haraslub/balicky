import { pickupPlace } from "./location.js";

const day = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Prague",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const date = new Intl.DateTimeFormat("cs-CZ", {
  timeZone: "Europe/Prague",
  day: "numeric",
  month: "numeric",
});
const time = new Intl.DateTimeFormat("cs-CZ", {
  timeZone: "Europe/Prague",
  hour: "2-digit",
  minute: "2-digit",
});

export function passDeadline(parcel, now) {
  const end = Date.parse(parcel.deadline);
  if (!Number.isFinite(end)) return "Termín neznámý";
  const label = day.format(end) === day.format(now) ? "Dnes" : date.format(end);
  return parcel.deadlinePrecision === "time"
    ? label + " do " + time.format(end)
    : label;
}

// Keep the original value untouched for the clipboard, including leading zeroes.
export function displayCode(code) {
  return /^\d{6}$/.test(code) ? code.slice(0, 3) + " " + code.slice(3) : code;
}

export function sameStop(left, right) {
  const place = pickupPlace(left.location);
  return Boolean(place && place.key === pickupPlace(right.location)?.key);
}
