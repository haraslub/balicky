import { fold } from "./parser-utils.js";
export function normalizeEmail(envelope) {
  // Remove HTML layout whitespace and link targets before matching visible fields.
  const text = envelope.text
    .replace(/[\u200B-\u200F\u034F\u00AD]/g, "")
    .replace(/\u00a0/g, " ")
    .replace(/https?:\/\/[^\s)]+/g, "")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((s) => s.trim())
    .join("\n")
    .replace(/\n{2,}/g, "\n");
  const body = `${envelope.subject}\n${text}`.slice(0, 150000),
    normalized = fold(body),
    all = fold(`${envelope.from}\n${body}`);
  return { ...envelope, rawText: envelope.text, text, body, normalized, all };
}
