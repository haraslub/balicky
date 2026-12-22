import { pragueTime } from "./email-deadline.js";
// Only consume a bounded, complete header block; never interpret arbitrary body dates.
export function originalEnvelope(input) {
  let result = { ...input };
  for (let depth = 0; depth < 3; depth++) {
    const text = result.text || "";
    const marker =
      /-{3,}[^\n]*(?:Původní e[‐‑-]?mail|Přeposlaná zpráva|Forwarded message|Original Message)[^\n]*\n/i.exec(
        text,
      );
    if (!marker || marker.index > 2000) break;
    const start = marker.index + marker[0].length;
    const head = text.slice(start, start + 1800);
    const from = /^(?:Od|From):[ \t]*(.+)$/im.exec(head);
    const to = /^(?:Komu|To):[ \t]*(.+)$/im.exec(head);
    const date = /^(?:Datum|Date|Sent):[ \t]*(.+)$/im.exec(head);
    const subject = /^(?:Předmět|Subject):[ \t]*(.+)$/im.exec(head);
    if (!from || !to || !date || !subject) break;
    const cz = date[1].match(
      /^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/,
    );
    let at = cz ? pragueTime(+cz[3], +cz[2], +cz[1], +cz[4], +cz[5]) : null;
    if (at && cz[6])
      at = new Date(Date.parse(at) + Number(cz[6]) * 1000).toISOString();
    if (!at || Date.parse(at) > Date.parse(result.receivedAt) + 300000) break;
    const end = Math.max(
      ...[from, to, date, subject].map((m) => m.index + m[0].length),
    );
    result = {
      ...result,
      from: from[1],
      subject: subject[1],
      receivedAt: at,
      text: text.slice(start + end).replace(/^\s*["']?\s*/, ""),
      recipientEmails: [
        ...(result.recipientEmails || []),
        ...(to[1].match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) || []),
      ],
      forwarded: true,
    };
  }
  return result;
}
