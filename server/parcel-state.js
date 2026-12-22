export function applyParcelEvent(previous, event, newId) {
  const fresh =
    !previous || new Date(event.receivedAt) >= new Date(previous.lastEventAt);
  let parcel = previous;
  if (fresh) {
    const terminal = ["collected", "returned"].includes(previous?.status);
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
      title: previous?.title || event.title,
      contents: previous?.contents || null,
      source: previous?.source || event.source || null,
      owner: previous?.owner || event.owner || null,
      sharedWith: previous?.sharedWith || [],
      manualPickup: ["collected", "returned"].includes(event.status)
        ? null
        : previous?.manualPickup || null,
      direction,
      status,
      deadline: actionable
        ? event.deadline || (samePhase ? previous?.deadline : null) || null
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
    // Backfilled history may provide ownership and posting direction without changing newer status.
    parcel = {
      ...previous,
      direction: event.directionExplicit ? event.direction : previous.direction,
      source: previous.source || event.source || null,
      owner: previous.owner || event.owner || null,
      pickupCode: previous.pickupCode || event.pickupCode || null,
      location: previous.location || event.location || null,
      openingHours: previous.openingHours || event.openingHours || null,
      orderNumber: previous.orderNumber || event.orderNumber || null,
    };
  }

  return parcel;
}
