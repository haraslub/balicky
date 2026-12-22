import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  chmodSync,
} from "node:fs";
import { resolve, join } from "node:path";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
export const dataDir = resolve(process.env.DATA_DIR || "data");
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
chmodSync(dataDir, 0o700);
const configPath = join(dataDir, "config.json");
export function readConfig() {
  try {
    return JSON.parse(readFileSync(configPath, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return {};
    throw e;
  }
}
export function saveConfig(patch) {
  const value = { ...readConfig(), ...patch };
  const tmp = `${configPath}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  chmodSync(tmp, 0o600);
  renameSync(tmp, configPath);
  return value;
}
export function passwordHash(password) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function checkPassword(password, stored) {
  if (typeof password !== "string" || password.length > 1024 || !stored)
    return false;
  const [salt, expected] = stored.split(":");
  const result = scryptSync(password, salt, 64);
  return timingSafeEqual(result, Buffer.from(expected, "hex"));
}
