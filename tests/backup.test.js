import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStore } from "../server/store.js";
import {
  createBackupWorker,
  restoreBackup,
  encryptBackup,
  decryptBackup,
} from "../server/backup.js";
test("encrypted daily backups restore independent database/config and reject tampering", async () => {
  const dir = mkdtempSync(join(tmpdir(), "parcel-backup-")),
    s = createStore(join(dir, "parcels.sqlite"));
  try {
    s.ingest({
      fingerprint: "one",
      carrier: "PPL",
      tracking: "123",
      status: "ready",
      receivedAt: new Date().toISOString(),
      sourceText: "private text",
      parserInput: { text: "private text" },
    });
    const config = {
      secret: "synthetic-test-only",
      dataProtection: { enabled: true, retentionDays: 0 },
    };
    const worker = createBackupWorker(s, () => config, dir);
    const result = await worker();
    assert.equal(result.ok, true);
    assert.equal((await worker()).file, result.file);
    const archive = join(dir, "backups", result.file),
      key = join(dir, "backup.key");
    assert.equal(readFileSync(archive).includes("private text"), false);
    const restored = restoreBackup(archive, key, join(dir, "recovery"));
    assert.equal(restored.parcelCount, 1);
    const clone = createStore(join(dir, "recovery", "parcels.sqlite"));
    assert.equal(
      clone.messages(clone.list()[0].id)[0].sourceText,
      "private text",
    );
    clone.close();
    assert.equal(
      JSON.parse(readFileSync(join(dir, "recovery", "config.json"))).secret,
      config.secret,
    );
    const buffer = readFileSync(archive);
    buffer[buffer.length - 1] ^= 1;
    assert.throws(() => decryptBackup(buffer, readFileSync(key)));
    assert.throws(() =>
      decryptBackup(encryptBackup({}, randomBytes(32)), randomBytes(32)),
    );
    assert.throws(() => restoreBackup(archive, key, join(dir, "recovery")));
    assert.equal(readdirSync(join(dir, "backups")).length, 1);
  } finally {
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
test("retention removes raw content only, preserves deduplication and parcel evidence", () => {
  const s = createStore(":memory:");
  const event = {
    fingerprint: "one",
    carrier: "PPL",
    tracking: "123",
    status: "collected",
    receivedAt: "2025-01-01",
    subject: "Collected",
    sourceText: "private text",
    parserInput: { text: "private text" },
  };
  const p = s.ingest(event).parcel;
  s.db.prepare("UPDATE messages SET imported_at=?").run("2025-01-01");
  assert.equal(s.purgeEmailContent(30, new Date("2026-01-01")), 1);
  assert.equal(s.messages(p.id)[0].sourceText, null);
  assert.equal(s.messages(p.id)[0].subject, "Collected");
  assert.equal(s.list()[0].status, "collected");
  assert.equal(s.ingest(event).duplicate, true);
  s.close();
});

test("disabled and failed backups never run retention", async () => {
  const dir = mkdtempSync(join(tmpdir(), "parcel-backup-failure-")),
    s = createStore(":memory:");
  let purged = 0;
  const original = s.purgeEmailContent;
  s.purgeEmailContent = () => {
    purged++;
  };
  try {
    const disabled = createBackupWorker(
      s,
      () => ({ dataProtection: { enabled: false, retentionDays: 30 } }),
      dir,
    );
    assert.equal((await disabled()).disabled, true);
    assert.equal(purged, 0);
    const manual = await disabled(true);
    assert.equal(manual.ok, true);
    assert.equal(manual.purged, 0);
    assert.equal(purged, 0);
    writeFileSync(join(dir, "backup.key"), "invalid key", { mode: 0o600 });
    const failed = createBackupWorker(
      s,
      () => ({ dataProtection: { enabled: true, retentionDays: 30 } }),
      dir,
    );
    assert.equal((await failed(true)).ok, false);
    assert.equal(purged, 0);
  } finally {
    s.purgeEmailContent = original;
    s.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
