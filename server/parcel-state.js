import { isTerminal } from "../shared/parcel-status.js";

export function applyParcelEvent(previous, event, newId) {
  const fresh =
    !previous || new Date(event.receivedAt) >= new Date(previous.lastEventAt);
  const title =
    previous?.title === "Zásilka z Vinted" &&
    event.source === "Vinted" &&
    event.direction === "outgoing" &&
    event.status === "to_send" &&
    event.title
      ? event.title
      : previous?.title || event.title;
  let parcel = previous;
  if (fresh) {
    const terminal = isTerminal(previous?.status);
    // A delayed transit update must not undo a confirmed pickup. Returns may supersede it.
    const status =
      terminal && event.status !== "returned"
        ? previous.status
        : event.status === "unknown"
          ? previous?.status || "unknown"
          : event.status;
    const direction = event.directionExplicit
      ? event.direction
      : previous?.direction || "incoming";
    const actionable = ["ready", "to_send"].includes(status);
    const samePhase = previous?.status === status;
    parcel = {
      id: previous?.id || newId,
      carrier: event.carrier,
      tracking: event.tracking,
      orderNumber: event.orderNumber || previous?.orderNumber || null,
      title,
      contents: previous?.contents || null,
      source: previous?.source || event.source || null,
      owner: previous?.owner || event.owner || null,
      sharedWith: previous?.sharedWith || [],
      // An actual new pickup or a terminal notice supersedes manual dismissal.
      manualDoneAt:
        isTerminal(status) ||
        (actionable &&
          event.status !== "unknown" &&
          Date.parse(event.receivedAt) > Date.parse(previous?.manualDoneAt))
          ? null
          : previous?.manualDoneAt || null,
      manualPickup: isTerminal(event.status)
        ? null
        : previous?.manualPickup || null,
      direction,
      status,
      deadline: actionable
        ? event.deadline || (samePhase ? previous?.deadline : null) || null
        : null,
      // A newer undated reminder can arrive before an earlier extension.
      deadlineSourceAt: actionable
        ? event.deadline
          ? event.receivedAt
          : samePhase && previous.deadline
            ? previous.deadlineSourceAt || previous.lastEventAt
            : null
        : null,
      deadlinePrecision: actionable
        ? event.deadlinePrecision ||
          (samePhase ? previous?.deadlinePrecision : null) ||
          null
        : null,
      deadlineEvidence: actionable
        ? event.deadlineEvidence ||
          (samePhase ? previous?.deadlineEvidence : null) ||
          null
        : null,
      pickupCode: event.pickupCode || previous?.pickupCode || null,
      location: event.location || previous?.location || null,
      openingHours: event.openingHours || previous?.openingHours || null,
      lastEventAt: event.receivedAt,
      sourceSubject: event.subject,
      reviewReasons: [],
      archived: previous?.archived || false,
    };
    if (!parcel.tracking)
      parcel.reviewReasons.push(
        "Chybí sledovací číslo. Zpráva zůstává samostatně.",
      );
    if (status === "unknown")
      parcel.reviewReasons.push("Stav zásilky není jednoznačný.");
    if (actionable && !parcel.deadline)
      parcel.reviewReasons.push(
        "Termín zatím není známý. Připomenutí před koncem nelze naplánovat.",
      );
  }
  if (!fresh) {
    // A later transit update cannot undo a real pickup, even when it arrived first.
    // Keep the latest timestamp and never replace a newer deadline or a manual edit.
    parcel = {
      ...previous,
      title,
      direction: event.directionExplicit ? event.direction : previous.direction,
      source: previous.source || event.source || null,
      owner: previous.owner || event.owner || null,
      pickupCode: previous.pickupCode || event.pickupCode || null,
      location: previous.location || event.location || null,
      openingHours: previous.openingHours || event.openingHours || null,
      orderNumber: previous.orderNumber || event.orderNumber || null,
    };
    if (
      isTerminal(event.status) &&
      (!isTerminal(previous.status) || previous.manualPickup)
    ) {
      Object.assign(parcel, {
        status: event.status,
        manualPickup: null,
        manualDoneAt: null,
        deadline: null,
        deadlineSourceAt: null,
        deadlinePrecision: null,
        deadlineEvidence: null,
        reviewReasons: [],
      });
    } else if (
      previous.status === event.status &&
      ["ready", "to_send"].includes(event.status) &&
      event.deadline &&
      (!previous.deadline ||
        Date.parse(event.receivedAt) >
          Date.parse(previous.deadlineSourceAt || previous.lastEventAt))
    ) {
      parcel.deadline = event.deadline;
      parcel.deadlineSourceAt = event.receivedAt;
      parcel.deadlinePrecision = event.deadlinePrecision;
      parcel.deadlineEvidence = event.deadlineEvidence;
      parcel.reviewReasons = (previous.reviewReasons || []).filter(
        (r) => !r.startsWith("Termín zatím není známý"),
      );
    }
  }

  return parcel;
}
