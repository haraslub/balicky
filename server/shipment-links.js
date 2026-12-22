import { fold } from "./parser-utils.js";

export function saveParcel(db, parcel) {
  db.prepare("UPDATE parcels SET data=?, updated_at=? WHERE id=?").run(
    JSON.stringify(parcel),
    parcel.lastEventAt,
    parcel.id,
  );
}

export function evidence(db, id) {
  return db
    .prepare("SELECT data FROM messages WHERE parcel_id=?")
    .all(id)
    .map((row) => JSON.parse(row.data));
}

const comparableTitle = (title = "") =>
  fold(title)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

export function completionTarget(db, event) {
  const title = comparableTitle(event.completionTitle);
  if (!title || title === "zasilka z vinted") return null;
  const matches = db
    .prepare("SELECT data FROM parcels")
    .all()
    .map((row) => JSON.parse(row.data))
    .filter(
      (p) =>
        p.source === "Vinted" &&
        p.direction === "outgoing" &&
        comparableTitle(p.title) === title &&
        Date.parse(event.receivedAt) >= Date.parse(p.lastEventAt),
    );
  if (matches.length !== 1) return null;
  const [p] = matches;
  if (
    Date.parse(event.receivedAt) - Date.parse(p.lastEventAt) > 30 * 86400000 ||
    p.archived ||
    p.manualPickup ||
    p.status === "returned" ||
    p.status === "cancelled" ||
    (event.owner && event.owner !== p.owner)
  )
    return null;
  return p;
}

export function confirmDelivery(db, parcel, event) {
  const updated = {
    ...parcel,
    status: "collected",
    manualPickup: null,
    manualDoneAt: null,
    deadline: null,
    deadlineSourceAt: null,
    deadlinePrecision: null,
    deadlineEvidence: null,
    lastEventAt: event.receivedAt,
    sourceSubject: event.subject,
    reviewReasons: [],
  };
  saveParcel(db, updated);
  return updated;
}

export function untouched(p) {
  return (
    !p.archived &&
    !p.manualPickup &&
    !p.manualDoneAt &&
    !p.sharedWith?.length &&
    !p.contents
  );
}

// Vinted sometimes sends only a numeric shipping label. Require the actual
// outbound handoff from the same household member, never just a matching number.
export function linkShippingLabel(db, parcel) {
  if (!["Neznámý dopravce", "Zásilkovna", "GLS"].includes(parcel.carrier))
    return;
  const digits = parcel.tracking?.replace(/^Z/, "");
  if (!/^\d{10,11}$/.test(digits)) return;
  const rows = db
    .prepare("SELECT data FROM parcels WHERE identity IN (?,?,?)")
    .all("Neznámý dopravce:" + digits, "GLS:" + digits, "Zásilkovna:Z" + digits)
    .map((row) => JSON.parse(row.data));
  if (
    rows.length !== 2 ||
    !rows.every(untouched) ||
    !rows.some((p) => p.id === parcel.id)
  )
    return;
  const label = rows.find((p) => p.carrier === "Neznámý dopravce");
  const carrier = rows.find((p) => p !== label);
  if (
    !label ||
    !label.owner ||
    label.owner !== carrier.owner ||
    label.source !== "Vinted" ||
    label.direction !== "outgoing" ||
    !["to_send", "collected"].includes(label.status) ||
    !["in_transit", "to_send"].includes(carrier.status) ||
    (carrier.source && carrier.source !== "Vinted") ||
    label.location ||
    label.pickupCode ||
    label.orderNumber
  )
    return;

  const messages = evidence(db, label.id);
  const shipping = messages.filter((m) => m.kind !== "vinted_completion");
  if (
    shipping.length !== 1 ||
    shipping[0].status !== "to_send" ||
    !/^Kód pro odeslání předmětu |kód pro odeslání \/ přepravní štítek/i.test(
      shipping[0].subject,
    ) ||
    !/@(?:[a-z0-9.-]+\.)?vinted\.(cz|com)(?:>|\s|$)/i.test(
      shipping[0].parserInput?.from,
    )
  )
    return;
  const posted = evidence(db, carrier.id).some((m) => {
    const age = Date.parse(m.receivedAt) - Date.parse(shipping[0].receivedAt);
    return (
      age >= 0 &&
      age <= 14 * 86400000 &&
      m.tracking === carrier.tracking &&
      (carrier.carrier === "GLS"
        ? /^GLS - (?:Převzetí balíku č\.|PIN kód pro bezštítkové odeslání balíku)/i.test(
            m.subject,
          )
        : m.direction === "outgoing" &&
          /^Zásilka byla převzata do dopravy/i.test(m.subject))
    );
  });
  if (!posted) return;
  let merged = {
    ...carrier,
    source: "Vinted",
    title: label.title,
    direction: "outgoing",
  };
  if (label.status === "collected") {
    const confirmation = messages.find(
      (m) =>
        m.kind === "vinted_completion" &&
        comparableTitle(m.completionTitle) === comparableTitle(label.title) &&
        Date.parse(m.receivedAt) >= Date.parse(carrier.lastEventAt),
    );
    if (
      !confirmation ||
      (confirmation.owner && confirmation.owner !== label.owner)
    )
      return;
    merged = confirmDelivery(db, merged, confirmation);
  } else saveParcel(db, merged);
  db.prepare("UPDATE messages SET parcel_id=? WHERE parcel_id=?").run(
    merged.id,
    label.id,
  );
  db.prepare("DELETE FROM parcels WHERE id=?").run(label.id);
  return merged;
}
