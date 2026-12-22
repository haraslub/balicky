import { originalEnvelope } from "./email-envelope.js";
import { normalizeEmail } from "./email-normalize.js";
import { parseAlzaEmail } from "./alza-parser.js";
import { parseCarrierEmail } from "./carrier-parser.js";
export { hash } from "./parser-utils.js";
export { extractDeadline, pragueTime } from "./email-deadline.js";
export { originalEnvelope } from "./email-envelope.js";
export function parseParcelEmail(input) {
  let {
    from = "",
    subject = "",
    text = "",
    receivedAt = new Date().toISOString(),
    messageId = "",
    recipientEmails = [],
    forwarded = false,
  } = originalEnvelope(input);
  const context = {
    ...normalizeEmail({
      from,
      subject,
      text,
      receivedAt,
      messageId,
      recipientEmails,
      forwarded,
    }),
    input,
  };
  const parsed = parseAlzaEmail(context) || parseCarrierEmail(context);
  return parsed
    ? {
        ...parsed,
        parserInput: {
          from,
          subject,
          text,
          receivedAt,
          messageId,
          recipientEmails,
          forwarded,
        },
      }
    : null;
}
