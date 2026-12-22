export function ownerFromEmail(event, members = []) {
  const addresses = (event.recipientEmails || []).map((s) => s.toLowerCase());
  const matches = members.filter((member) =>
    member.emails.some((email) => addresses.includes(email.toLowerCase())),
  );
  return matches.length === 1 ? matches[0].name : null;
}
export function withFamily(event, config) {
  return event
    ? { ...event, owner: ownerFromEmail(event, config.family || []) }
    : null;
}
export function emailAddresses(text) {
  return [
    ...new Set(
      String(text || "").match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || [],
    ),
  ];
}
