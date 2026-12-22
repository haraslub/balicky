import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  createHash,
} from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  chmodSync,
  mkdtempSync,
  rmSync,
  existsSync,
  readdirSync,
} from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
const magic = Buffer.from("PBI1");
const digest = (buffer) => createHash("sha256").update(buffer).digest("hex");
export function encryptBackup(payload, key) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(magic);
  const body = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);
  return Buffer.concat([magic, iv, cipher.getAuthTag(), body]);
}
export function decryptBackup(buffer, key) {
  if (!buffer.subarray(0, 4).equals(magic))
    throw new Error("Unknown backup format");
  const cipher = createDecipheriv("aes-256-gcm", key, buffer.subarray(4, 16));
  cipher.setAAD(magic);
  cipher.setAuthTag(buffer.subarray(16, 32));
  return JSON.parse(
    Buffer.concat([
      cipher.update(buffer.subarray(32)),
      cipher.final(),
    ]).toString("utf8"),
  );
}
export function restoreBackup(archive, keyPath, destination) {
  if (existsSync(destination))
    throw new Error("Restore destination must not exist");
  const payload = decryptBackup(readFileSync(archive), readFileSync(keyPath));
  if (payload.version !== 1) throw new Error("Unknown payload version");
  const database = Buffer.from(payload.database, "base64");
  if (digest(database) !== payload.sha256)
    throw new Error("Database checksum mismatch");
  JSON.parse(payload.config);
  mkdirSync(destination, { recursive: true, mode: 0o700 });
  try {
    const path = join(destination, "parcels.sqlite");
    writeFileSync(path, database, { mode: 0o600 });
    const db = new DatabaseSync(path, { readOnly: true });
    try {
      if (db.prepare("PRAGMA integrity_check").get().integrity_check !== "ok")
        throw new Error("Invalid restored database");
      if (
        db.prepare("SELECT count(*) AS n FROM parcels").get().n !==
        payload.parcelCount
      )
        throw new Error("Parcel count mismatch");
    } finally {
      db.close();
    }
    writeFileSync(join(destination, "config.json"), payload.config, {
      mode: 0o600,
    });
    return { parcelCount: payload.parcelCount, createdAt: payload.createdAt };
  } catch (e) {
    rmSync(destination, { recursive: true, force: true });
    throw e;
  }
}
export function createBackupWorker(store, getConfig, dataDir) {
  let running = false;
  return async function protect(force = false) {
    if (running) return { busy: true };
    const protection = getConfig().dataProtection || {
      enabled: true,
      retentionDays: 0,
    };
    if (!protection.enabled && !force) return { disabled: true };
    const last = store.meta.get("backupStatus");
    if (!force && last?.ok && Date.now() - Date.parse(last.at) < 86400000)
      return last;
    running = true;
    const folder = join(dataDir, "backups");
    let scratch;
    try {
      mkdirSync(folder, { recursive: true, mode: 0o700 });
      chmodSync(folder, 0o700);
      const keyPath = join(dataDir, "backup.key");
      if (!existsSync(keyPath))
        writeFileSync(keyPath, randomBytes(32), { mode: 0o600, flag: "wx" });
      chmodSync(keyPath, 0o600);
      const key = readFileSync(keyPath);
      if (key.length !== 32) throw new Error("Invalid backup key");
      scratch = mkdtempSync(join(folder, ".verify-"));
      chmodSync(scratch, 0o700);
      const databasePath = join(scratch, "snapshot.sqlite");
      store.db.prepare("VACUUM INTO ?").run(databasePath);
      chmodSync(databasePath, 0o600);
      const database = readFileSync(databasePath);
      const payload = {
        version: 1,
        createdAt: new Date().toISOString(),
        database: database.toString("base64"),
        sha256: digest(database),
        parcelCount: store.list().length,
        config: JSON.stringify(getConfig()),
      };
      const name = `parcel-${Date.now()}-${randomBytes(4).toString("hex")}.enc`;
      const path = join(folder, name),
        tmp = path + ".tmp";
      writeFileSync(tmp, encryptBackup(payload, key), { mode: 0o600 });
      // Verify an independent decrypted database and config before publishing or retention.
      restoreBackup(tmp, keyPath, join(scratch, "restored"));
      renameSync(tmp, path);
      const purged = protection.enabled && protection.retentionDays
        ? store.purgeEmailContent(protection.retentionDays)
        : 0;
      const result = {
        ok: true,
        at: payload.createdAt,
        verifiedAt: new Date().toISOString(),
        parcelCount: payload.parcelCount,
        file: name,
        purged,
        location: "local",
      };
      store.meta.set("backupStatus", result);
      // Keep 14 verified archives; only prune after the current restore check passes.
      const archives = readdirSync(folder)
        .filter((f) => /^parcel-\d+-[a-f0-9]+\.enc$/.test(f))
        .sort();
      for (const file of archives.slice(0, -14)) rmSync(join(folder, file));
      return result;
    } catch {
      const result = {
        ok: false,
        at: new Date().toISOString(),
        error: "Záloha nebo ověření obnovy se nezdařilo.",
        lastSuccessfulAt: last?.ok ? last.at : last?.lastSuccessfulAt || null,
      };
      store.meta.set("backupStatus", result);
      return result;
    } finally {
      if (scratch) rmSync(scratch, { recursive: true, force: true });
      running = false;
    }
  };
}
