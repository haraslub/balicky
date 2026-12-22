import { applyParcelEvent } from "./parcel-state.js";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, chmodSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";

const comparableTitle = (title = "") =>
  title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function createStore(path) {
  if (path !== ":memory:")
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  if (path !== ":memory:") chmodSync(path, 0o600);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS parcels(id TEXT PRIMARY KEY, identity TEXT UNIQUE NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS messages(fingerprint TEXT PRIMARY KEY, parcel_id TEXT, data TEXT NOT NULL, imported_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS subscriptions(id TEXT PRIMARY KEY,data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS import_issues(id TEXT PRIMARY KEY,data TEXT NOT NULL,recorded_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS reminders(key TEXT PRIMARY KEY,sent_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS messages_parcel ON messages(parcel_id);
  `);
  const meta = {
    get: (key) => {
      const row = db.prepare("SELECT value FROM metadata WHERE key=?").get(key);
      return row ? JSON.parse(row.value) : null;
    },
    set: (key, value) =>
      db
        .prepare(
          "INSERT INTO metadata VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
        )
        .run(key, JSON.stringify(value)),
  };
  return {
    db,
    meta,
    list() {
      return db
        .prepare("SELECT data FROM parcels ORDER BY updated_at DESC")
        .all()
        .map((r) => JSON.parse(r.data));
    },
    messages(id) {
      return db
        .prepare(
          "SELECT data FROM messages WHERE parcel_id=? ORDER BY imported_at DESC LIMIT 30",
        )
        .all(id)
        .map((r) => JSON.parse(r.data));
    },
    purgeEmailContent(days, now = new Date()) {
      if (!Number.isInteger(days) || days < 1) throw new Error('Invalid retention');
      const cutoff=new Date(now.getTime()-days*86400000).toISOString();
      let count=0;
      db.exec('BEGIN IMMEDIATE');
      try {
        for(const row of db.prepare('SELECT fingerprint,data FROM messages WHERE imported_at < ?').all(cutoff)) {
          const message=JSON.parse(row.data);
          if(!message.sourceText && !message.parserInput)continue;
          message.sourceText=null;delete message.parserInput;
          message.contentRemovedAt=now.toISOString();
          db.prepare('UPDATE messages SET data=? WHERE fingerprint=?').run(JSON.stringify(message),row.fingerprint);count++;
        }
        db.exec('COMMIT');return count;
      } catch(e) {db.exec('ROLLBACK');throw e;}
    },
    recordImportIssue(issue) {
      if (!issue) return;
      db.prepare('INSERT OR IGNORE INTO import_issues VALUES(?,?,?)').run(issue.id,JSON.stringify(issue),new Date().toISOString());
      db.exec('DELETE FROM import_issues WHERE id NOT IN (SELECT id FROM import_issues ORDER BY recorded_at DESC LIMIT 100)');
    },
    importIssues() {return db.prepare('SELECT data FROM import_issues ORDER BY recorded_at DESC LIMIT 50').all().map(row=>JSON.parse(row.data));},
    ingest(event) {
      if (
        db
          .prepare("SELECT 1 FROM messages WHERE fingerprint=?")
          .get(event.fingerprint)
      )
        return { duplicate: true };
      if (event.kind === "vinted_completion") {
        const title = comparableTitle(event.completionTitle);
        const matches = db
          .prepare("SELECT identity,data FROM parcels")
          .all()
          .map((row) => ({ ...row, parcel: JSON.parse(row.data) }))
          .filter(
            ({ parcel }) =>
              title &&
              comparableTitle(parcel.title) === title &&
              parcel.source === "Vinted" &&
              parcel.direction === "outgoing" &&
              parcel.status !== "returned" &&
              new Date(event.receivedAt) >= new Date(parcel.lastEventAt),
          );
        const match = matches.length === 1 ? matches[0] : null;
        db.exec("BEGIN IMMEDIATE");
        try {
          db.prepare("INSERT INTO messages VALUES(?,?,?,?)").run(
            event.fingerprint,
            match?.parcel.id || null,
            JSON.stringify(event),
            new Date().toISOString(),
          );
          if (match) {
            const parcel = {
              ...match.parcel,
              status: "collected",
              manualPickup: null,
              deadline: null,
              deadlinePrecision: null,
              deadlineEvidence: null,
              lastEventAt: event.receivedAt,
              sourceSubject: event.subject,
              reviewReasons: [],
            };
            db.prepare("UPDATE parcels SET data=?,updated_at=? WHERE identity=?").run(
              JSON.stringify(parcel),
              parcel.lastEventAt,
              match.identity,
            );
            db.exec("COMMIT");
            return { duplicate: false, parcel };
          }
          db.exec("COMMIT");
          return { duplicate: false, unmatched: true };
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      }
      const identity = event.tracking
        ? `${event.carrier}:${event.tracking.toUpperCase()}`
        : `unmatched:${event.fingerprint}`;
      const row = db
        .prepare("SELECT data FROM parcels WHERE identity=?")
        .get(identity);
      const previous = row ? JSON.parse(row.data) : null;
      const parcel = applyParcelEvent(previous, event, previous?.id || randomUUID());
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare("INSERT INTO messages VALUES(?,?,?,?)").run(
          event.fingerprint,
          parcel.id,
          JSON.stringify(event),
          new Date().toISOString(),
        );
        db.prepare(
          "INSERT INTO parcels VALUES(?,?,?,?) ON CONFLICT(identity) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at",
        ).run(parcel.id, identity, JSON.stringify(parcel), parcel.lastEventAt);
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      return { duplicate: false, parcel };
    },
    updateExtraction(id, patch) {
      const row = db.prepare("SELECT data FROM parcels WHERE id=?").get(id);
      if (!row) return null;
      const parcel = JSON.parse(row.data);
      for (const field of ["pickupCode", "location", "deadline", "deadlinePrecision", "deadlineEvidence"])
        if (field in patch) parcel[field] = patch[field];
      db.prepare("UPDATE parcels SET data=? WHERE id=?").run(JSON.stringify(parcel), id);
      return parcel;
    },
    updateDetails(id, patch) {
      const row = db.prepare("SELECT data FROM parcels WHERE id=?").get(id);
      if (!row) return null;
      const parcel = JSON.parse(row.data);
      if ("sharedWith" in patch) parcel.sharedWith = [...new Set(patch.sharedWith)];
      for (const key of ["source", "owner"])
        if (key in patch) parcel[key] = patch[key] || null;
      if (
        patch.collected === true &&
        parcel.direction === "incoming" &&
        parcel.status === "ready"
      ) {
        parcel.manualPickup = {
          previousStatus: parcel.status,
          deadline: parcel.deadline,
          deadlinePrecision: parcel.deadlinePrecision,
          deadlineEvidence: parcel.deadlineEvidence,
          at: new Date().toISOString(),
        };
        parcel.status = "collected";
      }
      if (patch.collected === false && parcel.manualPickup) {
        parcel.status = parcel.manualPickup.previousStatus;
        for (const key of ["deadline", "deadlinePrecision", "deadlineEvidence"])
          parcel[key] = parcel.manualPickup[key] || null;
        parcel.manualPickup = null;
      }
      db.prepare("UPDATE parcels SET data=? WHERE id=?").run(
        JSON.stringify(parcel),
        id,
      );
      return parcel;
    },
    collectGroup(ids, batchId, undo = false) {
      const changed = [];
      db.exec('BEGIN IMMEDIATE');
      try {
        for (const id of ids) {
          const row = db.prepare('SELECT data FROM parcels WHERE id=?').get(id);
          const p = row && JSON.parse(row.data);
          if (!p) throw new Error('missing parcel');
          if (undo) {
            if (p.manualPickup?.batchId !== batchId) continue;
            p.status = p.manualPickup.previousStatus;
            for (const key of ['deadline','deadlinePrecision','deadlineEvidence']) p[key] = p.manualPickup[key] || null;
            p.manualPickup = null;
          } else {
            if (p.status !== 'ready' || p.direction !== 'incoming' || p.archived) throw new Error('parcel changed');
            p.manualPickup = {batchId, previousStatus:p.status, deadline:p.deadline, deadlinePrecision:p.deadlinePrecision, deadlineEvidence:p.deadlineEvidence, at:new Date().toISOString()};
            p.status='collected';
          }
          db.prepare('UPDATE parcels SET data=? WHERE id=?').run(JSON.stringify(p),id);
          changed.push(id);
        }
        db.exec('COMMIT');
        return changed;
      } catch(e) { db.exec('ROLLBACK'); throw e; }
    },
    archive(id, archived) {
      const row = db.prepare("SELECT data FROM parcels WHERE id=?").get(id);
      if (!row) return false;
      const p = JSON.parse(row.data);
      p.archived = archived;
      db.prepare("UPDATE parcels SET data=? WHERE id=?").run(
        JSON.stringify(p),
        id,
      );
      return true;
    },
    subscribe(id, subscription, ownerEmail = null) {
      db.prepare(
        "INSERT INTO subscriptions VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
      ).run(id, JSON.stringify({ ...subscription, ownerEmail }));
    },
    unsubscribe(id) {
      db.prepare("DELETE FROM subscriptions WHERE id=?").run(id);
    },
    subscriptions() {
      return db
        .prepare("SELECT * FROM subscriptions")
        .all()
        .map((s) => {
          const data = JSON.parse(s.data);
          return { id: s.id, data, ownerEmail: data.ownerEmail || null };
        });
    },
    wasSent(key) {
      return !!db.prepare("SELECT 1 FROM reminders WHERE key=?").get(key);
    },
    markSent(key) {
      db.prepare("INSERT OR IGNORE INTO reminders VALUES(?,?)").run(
        key,
        new Date().toISOString(),
      );
    },
    close() {
      db.close();
    },
  };
}
