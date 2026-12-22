import { parseParcelEmail } from "./parser.js";

// Only repair the known Vinted numeric-Packeta identity bug. Refuse ambiguous edits.
export function reconcilePacketa(db, { apply = false } = {}) {
  db.exec("BEGIN IMMEDIATE");
  const changes = [];
  try {
    const rows = db.prepare("SELECT id,identity,data FROM parcels").all();
    for (const row of rows) {
      const old = JSON.parse(row.data);
      if (
        old.carrier !== "Zásilkovna" ||
        !/^\d{10}$/.test(old.tracking || "") ||
        old.status !== "unknown"
      )
        continue;
      if (old.archived || old.manualPickup)
        throw new Error("Edited legacy parcel needs manual review");
      const messages = db
        .prepare("SELECT fingerprint,data FROM messages WHERE parcel_id=?")
        .all(old.id);
      const events = messages.map((m) => {
        const e = JSON.parse(m.data);
        if (!/^Kód pro odeslání předmětu/.test(e.subject))
          throw new Error("Unrecognized legacy message");
        const parsed = parseParcelEmail({
          from: "no-reply@vinted.cz",
          subject: e.subject,
          text: e.sourceText,
          receivedAt: e.receivedAt,
          messageId: e.messageId,
        });
        if (
          parsed?.tracking !== `Z${old.tracking}` ||
          parsed.carrier !== old.carrier ||
          parsed.status !== "to_send"
        )
          throw new Error("Legacy evidence mismatch");
        return {
          fingerprint: m.fingerprint,
          event: {
            ...e,
            tracking: parsed.tracking,
            direction: "outgoing",
            directionExplicit: true,
            status: "to_send",
            reviewReasons: parsed.reviewReasons,
          },
        };
      });
      if (!events.length) throw new Error("Missing legacy evidence");
      const identity = `Zásilkovna:Z${old.tracking}`;
      const targetRow = rows.find((r) => r.identity === identity);
      const target = targetRow
        ? JSON.parse(targetRow.data)
        : { ...old, tracking: `Z${old.tracking}`, status: "to_send" };
      for (const field of ["owner", "source"]) {
        if (old[field] && target[field] && old[field] !== target[field])
          throw new Error("Conflicting household edits");
        target[field] ||= old[field] || null;
      }
      target.direction = "outgoing";
      if (!targetRow) target.reviewReasons = events.at(-1).event.reviewReasons;
      changes.push({
        from: old.id,
        to: target.id,
        tracking: target.tracking,
        messages: events.length,
      });
      if (apply) {
        for (const e of events)
          db.prepare(
            "UPDATE messages SET parcel_id=?,data=? WHERE fingerprint=?",
          ).run(target.id, JSON.stringify(e.event), e.fingerprint);
        if (targetRow) {
          db.prepare("UPDATE parcels SET data=? WHERE id=?").run(
            JSON.stringify(target),
            target.id,
          );
          db.prepare("DELETE FROM parcels WHERE id=?").run(old.id);
        } else
          db.prepare("UPDATE parcels SET identity=?,data=? WHERE id=?").run(
            identity,
            JSON.stringify(target),
            old.id,
          );
      }
    }
    db.exec(apply ? "COMMIT" : "ROLLBACK");
    return changes;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
