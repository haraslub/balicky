import { fold, hash } from "./parser-utils.js";
import { extractDeadline } from "./email-deadline.js";
export function parseAlzaEmail({
  from,
  subject,
  text,
  body,
  receivedAt,
  recipientEmails,
  forwarded,
  messageId,
  input,
}) {
  const alzaOrder = /@(?:[a-z0-9.-]+\.)?alza\.cz\b/i.test(from)
    ? fold(subject).match(
        /(?:obj\.?\s*c\.?|objednavk(?:a|u|y)?\s*(?:c\.?|cislo)?|nakupu\s*)(?:\s*[:#.-]?\s*)(\d{9,11})\b/,
      )?.[1]
    : null;
  if (alzaOrder) {
    const heading = fold(subject);
    const status =
      /pripraveno (?:v alzaboxu|na prodejne)|posledni moznost na vyzvednuti/.test(
        heading,
      )
        ? "ready"
        : /vyzvednut[ao]|prevzal[ia] jste/.test(heading)
          ? "collected"
          : /odeslali vas nakup|uz to chystame|dekujeme za objednavku|zpozdeni objednavky/.test(
                heading,
              )
            ? "in_transit"
            : null;
    if (status) {
      const deadline = extractDeadline(body, receivedAt);
      return {
        carrier: "Alza",
        source: "Alza",
        recipientEmails,
        tracking: alzaOrder,
        orderNumber: alzaOrder,
        title: `Objednávka Alza ${alzaOrder}`,
        direction: "incoming",
        directionExplicit: true,
        status,
        deadline: deadline?.at || null,
        deadlinePrecision: deadline?.precision || null,
        deadlineEvidence: deadline?.evidence || null,
        pickupCode: (() => {
          // Alza's HTML table converts to column headings followed by spaced digits.
          const code = body.match(
            /(?:k[oó]d|pin)\s+(?:pro\s+)?vyzvednut[ií]\s*[:：]?\s*(?:(?:Částka\s+k\s+úhradě\s+K\s+vyzvednutí\s+do)\s*)?(\d{3}\s+\d{3}|[A-Z0-9]{4,12})\b/i,
          )?.[1];
          return code && /\d/.test(code) ? code.replace(/\s/g, "") : null;
        })(),
        location: (() => {
          const box = body.match(
            /dorazila\s+do\s+AlzaBoxu\s*[-–]\s*([^\n]{2,150}?)\s+na\s+adrese\s+([^\n]{4,150}?)(?=\s*\(?mapa\s*\/\s*navigace|\n|$)/i,
          );
          if (box)
            return `AlzaBox – ${box[1].replace(/[\[\]]/g, "").trim()}, ${box[2].replace(/[\[\]]/g, "").trim()}`;
          return (
            body
              .match(
                /(?:m[ií]sto vyzvednut[ií]|adresa alzaboxu)\s*[:：]\s*([^\n]{4,100})/i,
              )?.[1]
              ?.trim() || null
          );
        })(),
        receivedAt,
        forwarded,
        importedAt: input.receivedAt || receivedAt,
        subject,
        sourceText: body,
        reviewReasons:
          status === "ready" && !deadline
            ? ["E-mail neobsahuje jednoznačný termín."]
            : [],
        fingerprint: hash(`alza|${alzaOrder}|${subject}|${text}`),
        messageId,
      };
    }
  }
  return null;
}
