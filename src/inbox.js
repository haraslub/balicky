import { effectiveDeadline } from "./deadline.js";
import { groupByPlace, readyForPickup } from "./places.js";
import { reviewIssues } from "./parcel-review.js";

export function parcelGroup(p, now) {
  if (p.archived || ["collected", "returned"].includes(p.status))
    return "history";
  if (readyForPickup(p, now)) return "pickup";
  if (reviewIssues(p, now).length) return "review";
  if (p.status === "to_send" && p.direction === "outgoing") return "send";
  if (
    p.status === "in_transit" ||
    (p.status === "ready" && p.direction === "outgoing")
  )
    return "transit";
  return "review";
}

export function parcelStatus(p, now) {
  switch (parcelGroup(p, now)) {
    case "history":
      if (p.archived) return "Archivováno";
      if (p.status === "returned") return "Vráceno";
      return p.direction === "outgoing" ? "Doručeno" : "Vyzvednuto";
    case "pickup":
      return "K vyzvednutí";
    case "send":
      return "Odeslat";
    case "transit":
      if (p.status === "ready") return "Čeká na příjemce";
      return p.direction === "outgoing" ? "Odesláno" : "Na cestě";
    default:
      return "Ke kontrole";
  }
}

export function inbox(parcels, now) {
  const active = [],
    history = [];
  const sections = { pickup: [], send: [], transit: [], review: [] };
  for (const p of parcels) {
    const group = parcelGroup(p, now);
    if (group === "history") history.push(p);
    else {
      active.push(p);
      sections[group].push(p);
    }
  }
  const places = groupByPlace(active, now);
  const passes = places.flatMap((place) => place.pickups);
  const byDeadline = (a, b) =>
    (effectiveDeadline(a) ?? Infinity) - (effectiveDeadline(b) ?? Infinity);
  sections.pickup.sort(byDeadline);
  sections.send.sort(byDeadline);
  return { places, passes, sections, history };
}
