import { effectiveDeadline } from "./deadline.js";
import { pickupPlace } from "./location.js";

export function readyForPickup(parcel, now) {
  return (
    parcel.status === "ready" &&
    parcel.direction === "incoming" &&
    (effectiveDeadline(parcel) ?? Infinity) >= now
  );
}

// Only the already-visible, active parcels belong here. The last section
// groups missing locations for display only. It is never a pickup stop.
export function groupByPlace(active, now) {
  const groups = new Map();
  for (const parcel of active) {
    const place = pickupPlace(parcel.location);
    const key = place?.label ? place.key : "unknown";
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        label: place?.label || null,
        parcels: [],
      });
    }
    groups.get(key).parcels.push(parcel);
  }
  const deadline = (p) => effectiveDeadline(p) ?? Infinity;
  const byTime = (a, b) => deadline(a) - deadline(b);
  for (const group of groups.values()) {
    group.parcels.sort(
      (a, b) =>
        Number(readyForPickup(b, now)) - Number(readyForPickup(a, now)) ||
        byTime(a, b),
    );
    group.pickups = group.parcels.filter((p) => readyForPickup(p, now));
  }
  return [...groups.values()].sort(
    (a, b) =>
      Number(!a.label) - Number(!b.label) ||
      Number(!a.pickups.length) - Number(!b.pickups.length) ||
      (a.pickups.length &&
        b.pickups.length &&
        byTime(a.pickups[0], b.pickups[0])) ||
      (a.label || "").localeCompare(b.label || "", "cs", { numeric: true }),
  );
}
