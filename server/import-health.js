import { hash } from "./parser-utils.js";
export function importIssue(
  email,
  reason = "Zprávu o zásilce se nepodařilo přiřadit.",
) {
  const subject = String(email.subject || "").slice(0, 300);
  const sender = String(email.from || "").slice(0, 200);
  if (/newsletter|sleva|slevy|výprodej|akce|nabídka|novinky/i.test(subject))
    return null;
  if (
    !/zásilk|balíč|balík|vyzved|odeslán|doručen|tracking|shipment|delivery|objednávka.*(?:připraven|dokončen)/i.test(
      subject,
    )
  )
    return null;
  return {
    id: hash(email.messageId || `${sender}:${subject}:${email.receivedAt}`),
    subject,
    sender,
    receivedAt: email.receivedAt || new Date().toISOString(),
    reason,
  };
}
