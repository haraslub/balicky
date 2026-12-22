import { isTerminal } from "../shared/parcel-status.js";
import { effectiveDeadline } from "./deadline.js";
export function reviewIssues(parcel, now = Date.now()) {
  if (parcel.archived || parcel.manualDoneAt || isTerminal(parcel.status))
    return [];
  const issues = [];
  if (parcel.status === "unknown") issues.push("Stav není potvrzený");
  if (parcel.status === "ready" && parcel.direction === "incoming") {
    if (!parcel.pickupCode) issues.push("Chybí kód");
    if (!parcel.location) issues.push("Chybí místo");
  }
  if (["ready", "to_send"].includes(parcel.status)) {
    const deadline = effectiveDeadline(parcel);
    if (deadline !== null && deadline <= now)
      issues.push(
        parcel.status === "to_send"
          ? "Termín uplynul · odeslání není potvrzené"
          : "Termín uplynul · vyzvednutí není potvrzené",
      );
  }
  return issues;
}
export function statusEvidence(parcel, messages) {
  if (parcel.manualDoneAt) return { kind: "manual", at: parcel.manualDoneAt };
  if (parcel.manualPickup)
    return { kind: "manual", at: parcel.manualPickup.at };
  const match = [...messages]
    .filter(
      (m) =>
        m.status === parcel.status ||
        (parcel.status === "collected" && m.kind === "vinted_completion"),
    )
    .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt))[0];
  return match
    ? {
        kind: match.kind === "user_message" ? "user_message" : "email",
        at: match.receivedAt,
        subject: match.subject,
        fingerprint: match.fingerprint,
      }
    : { kind: "unknown" };
}
