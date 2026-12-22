import { isTerminal } from "../shared/parcel-status.js";
import { parseParcelEmail, hash } from "./parser.js";
import { applyParcelEvent } from "./parcel-state.js";
import {
  completionTarget,
  confirmDelivery,
  evidence,
  linkShippingLabel,
  saveParcel,
  untouched,
} from "./shipment-links.js";
import { previewReprocess } from "./reprocess.js";

const parcels = (db) =>
  db
    .prepare("SELECT data FROM parcels")
    .all()
    .map((row) => JSON.parse(row.data));
const byIdentity = (db, event) => {
  const row = db
    .prepare("SELECT data FROM parcels WHERE identity=?")
    .get(event.carrier + ":" + event.tracking);
  return row && JSON.parse(row.data);
};
const editable = (p) => p && untouched(p) && !isTerminal(p.status);
function clearIssue(db, event) {
  if (event.messageId)
    db.prepare("DELETE FROM import_issues WHERE id=?").run(
      hash(event.messageId),
    );
}

function repairLabel(db, p, events) {
  const labels = events.filter(
    (m) =>
      m.status === "to_send" &&
      m.source === "Vinted" &&
      m.tracking === p.tracking &&
      m.title &&
      m.title !== "Zásilka z Vinted",
  );
  if (
    p.title === "Zásilka z Vinted" &&
    p.direction === "outgoing" &&
    labels.length === 1
  ) {
    saveParcel(db, { ...p, title: labels[0].title });
    return true;
  }
  if (p.status !== "unknown" || events.length !== 1 || !events[0].parserInput)
    return;
  const [old] = events;
  const parsed = parseParcelEmail(old.parserInput);
  if (
    parsed?.source !== "Vinted" ||
    parsed.status !== "to_send" ||
    parsed.carrier !== p.carrier ||
    !p.tracking ||
    parsed.tracking !== p.tracking ||
    parsed.title !== p.title ||
    parsed.fingerprint !== old.fingerprint
  )
    return;
  const event = {
    ...old,
    status: "to_send",
    direction: "outgoing",
    directionExplicit: true,
    reviewReasons: parsed.reviewReasons,
  };
  db.prepare("UPDATE messages SET data=? WHERE fingerprint=?").run(
    JSON.stringify(event),
    old.fingerprint,
  );
  saveParcel(db, applyParcelEvent(p, event, p.id));
  return true;
}

function repairReply(db, p, events) {
  if (
    events.length !== 1 ||
    !events[0].parserInput ||
    p.source ||
    p.location ||
    p.pickupCode ||
    p.orderNumber
  )
    return;
  const [old] = events;
  const parsed = parseParcelEmail(old.parserInput);
  if (
    parsed?.carrier !== "GLS" ||
    !parsed.tracking ||
    !["unknown", "returned"].includes(parsed.status) ||
    !/^Re: .*\[glscz#\d+\]$/i.test(parsed.subject)
  )
    return;
  const target = byIdentity(db, parsed);
  if (
    !editable(target) ||
    !p.owner ||
    p.owner !== target.owner ||
    target.status !== "unknown" ||
    target.direction !== "incoming"
  )
    return;
  const delta = Date.parse(parsed.receivedAt) - Date.parse(target.lastEventAt);
  if (
    !(Math.abs(delta) <= 14 * 86400000) ||
    (delta < 0 && parsed.status === "returned")
  )
    return;
  const event = {
    ...old,
    tracking: parsed.tracking,
    status: parsed.status,
    reviewReasons: parsed.reviewReasons,
  };
  db.prepare("UPDATE messages SET parcel_id=?,data=? WHERE fingerprint=?").run(
    target.id,
    JSON.stringify(event),
    old.fingerprint,
  );
  db.prepare("DELETE FROM parcels WHERE id=?").run(p.id);
  if (delta >= 0) saveParcel(db, applyParcelEvent(target, event, target.id));
  return true;
}

// Caller supplies an isolated preview database or explicitly opts into a transaction on disk.
export function repairHistory(db, alzaEvents = []) {
  const counts = {
    labels: 0,
    shipments: 0,
    deliveries: 0,
    replies: 0,
    deadlines: 0,
    alzaNotices: 0,
  };
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const p of parcels(db).sort(
      (a, b) => Date.parse(a.lastEventAt) - Date.parse(b.lastEventAt),
    )) {
      if (!editable(p)) continue;
      if (p.source === "Vinted" && repairLabel(db, p, evidence(db, p.id)))
        counts.labels++;
      if (
        p.carrier === "GLS" &&
        !p.tracking &&
        p.status === "unknown" &&
        repairReply(db, p, evidence(db, p.id))
      )
        counts.replies++;
      if (p.carrier === "Alza" && p.status === "ready" && !p.deadline) {
        const { proposed } = previewReprocess(
          p,
          evidence(db, p.id).filter((m) => m.receivedAt === p.lastEventAt),
        );
        if (proposed.deadline) {
          const { deadline, deadlineEvidence, deadlinePrecision } = proposed;
          saveParcel(db, {
            ...p,
            deadline,
            deadlineEvidence,
            deadlinePrecision,
            reviewReasons: [],
          });
          counts.deadlines++;
        }
      }
    }
    for (const p of parcels(db)) {
      if (p.carrier === "Neznámý dopravce" && linkShippingLabel(db, p))
        counts.shipments++;
    }
    const pending = db
      .prepare("SELECT data FROM messages WHERE parcel_id IS NULL")
      .all();
    for (const row of pending) {
      const e = JSON.parse(row.data);
      if (e.kind !== "vinted_completion") continue;
      const p = completionTarget(db, e);
      if (!editable(p) || p.status !== "in_transit") continue;
      const recipients = e.parserInput?.recipientEmails || [];
      if (
        recipients.length &&
        !evidence(db, p.id).some((m) =>
          m.recipientEmails?.some((a) => recipients.includes(a)),
        )
      )
        continue;
      confirmDelivery(db, p, e);
      db.prepare("UPDATE messages SET parcel_id=? WHERE fingerprint=?").run(
        p.id,
        e.fingerprint,
      );
      clearIssue(db, e);
      counts.deliveries++;
    }
    for (const e of [...alzaEvents].sort(
      (a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt),
    )) {
      if (
        e.carrier !== "Alza" ||
        !["cancelled", "ready"].includes(e.status) ||
        !Number.isFinite(Date.parse(e.receivedAt))
      )
        continue;
      const p = byIdentity(db, e);
      if (
        !editable(p) ||
        !p.owner ||
        p.owner !== e.owner ||
        !p.tracking ||
        p.orderNumber !== e.orderNumber ||
        Date.parse(e.receivedAt) < Date.parse(p.lastEventAt)
      )
        continue;
      const added = db
        .prepare("INSERT OR IGNORE INTO messages VALUES(?,?,?,?)")
        .run(e.fingerprint, p.id, JSON.stringify(e), new Date().toISOString());
      if (!added.changes) continue;
      saveParcel(db, applyParcelEvent(p, e, p.id));
      clearIssue(db, e);
      counts.alzaNotices++;
    }
    db.exec("COMMIT");
    return counts;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
