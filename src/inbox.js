import { isTerminal } from "../shared/parcel-status.js";
import { effectiveDeadline } from "./deadline.js";
import { groupByPlace, readyForPickup } from "./places.js";
import { reviewIssues } from "./parcel-review.js";

export function parcelGroup(p, now) {
  if (p.archived || p.manualDoneAt || isTerminal(p.status)) return "history";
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
      if (p.manualDoneAt) return "Vyřízeno ručně";
      if (p.status === "cancelled") return "Zrušeno";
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

// Silence alone is never evidence of collection. Keep actionable stops visible.
function inactive(p, group, now) {
  if (group === "pickup" || group === "send") return false;
  const last = Date.parse(p.lastEventAt);
  const deadline = effectiveDeadline(p);
  return (deadline === null || deadline < now) && now - last >= 14 * 86400000;
}

export function inbox(parcels, now = Date.now()) {
  const active = [],
    history = [],
    stale = [];
  const sections = { pickup: [], send: [], transit: [], review: [] };
  for (const p of parcels) {
    const group = parcelGroup(p, now);
    if (group === "history") history.push(p);
    else if (inactive(p, group, now)) stale.push(p);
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
  return { places, passes, sections, stale, history };
}
