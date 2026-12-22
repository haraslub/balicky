import { createHash } from "node:crypto";

export const hash = (text) => createHash("sha256").update(text).digest("hex");
export const fold = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
