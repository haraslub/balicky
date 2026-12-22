const HOUR = 60 * 60 * 1000;

export function effectiveDeadline(parcel) {
  if (!parcel.deadline) return null;
  const deadline = Date.parse(parcel.deadline);
  if (!Number.isFinite(deadline)) return null;
  // Date-only deadlines are represented at 09:00 Prague time. Treat the
  // carrier's stated date as ending at midnight for expiry and countdowns.
  return deadline + (parcel.deadlinePrecision === "date" ? 15 * HOUR : 0);
}
