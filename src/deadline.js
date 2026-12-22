const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;

export function effectiveDeadline(parcel) {
  if (!parcel.deadline) return null;
  const deadline = Date.parse(parcel.deadline);
  if (!Number.isFinite(deadline)) return null;
  // Date-only deadlines are represented at 09:00 Prague time. Treat the
  // carrier's stated date as ending at midnight for expiry and countdowns.
  return deadline + (parcel.deadlinePrecision === "date" ? 15 * HOUR : 0);
}

export function pickupUrgency(parcel, now = Date.now()) {
  if (parcel.status !== "ready" || parcel.direction !== "incoming") return null;
  const deadline = effectiveDeadline(parcel);
  if (deadline === null) return null;
  const remaining = deadline - now;
  if (remaining <= 0 || remaining >= 24 * HOUR) return null;

  if (remaining < 4 * HOUR) {
    const totalMinutes = Math.floor(remaining / MINUTE);
    if (totalMinutes < 1)
      return { level: "critical", label: "Zbývá méně než minuta" };
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return {
      level: "critical",
      label: `Zbývá ${hours ? `${hours} h${minutes ? ` ${minutes} min` : ""}` : `${minutes} min`}`,
    };
  }

  return {
    level: "warning",
    label: `Zbývá ${Math.max(1, Math.floor(remaining / HOUR))} h`,
  };
}
