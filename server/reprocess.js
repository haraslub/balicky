import { parseParcelEmail, hash } from "./parser.js";
export function previewReprocess(parcel, messages) {
  const proposed = {};
  for (const message of [...messages].sort(
    (a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt),
  )) {
    // Retention deliberately keeps metadata without keeping the original text.
    if (!message.parserInput?.text && !message.sourceText) continue;
    const input = message.parserInput || {
      from: message.carrier === "Alza" ? "legacy@alza.cz" : message.carrier,
      subject: message.subject,
      text: message.sourceText,
      receivedAt: message.receivedAt,
      messageId: message.messageId,
    };
    const event = parseParcelEmail(input);
    if (
      !event ||
      event.carrier !== parcel.carrier ||
      !event.tracking ||
      event.tracking.toUpperCase() !== parcel.tracking?.toUpperCase()
    )
      continue;
    for (const field of ["pickupCode", "location"])
      if (event[field]) proposed[field] = event[field];
    if (
      !parcel.manualPickup &&
      ["ready", "to_send"].includes(parcel.status) &&
      event.status === parcel.status &&
      event.deadline
    ) {
      proposed.deadline = event.deadline;
      proposed.deadlinePrecision = event.deadlinePrecision;
      proposed.deadlineEvidence = event.deadlineEvidence;
    }
  }
  const changes = ["pickupCode", "location", "deadline"]
    .filter(
      (field) =>
        proposed[field] &&
        (proposed[field] !== parcel[field] ||
          (field === "deadline" &&
            proposed.deadlinePrecision !== parcel.deadlinePrecision)),
    )
    .map((field) => ({
      field,
      before: parcel[field] || null,
      after: proposed[field],
    }));
  return {
    changes,
    proposed,
    token: hash(JSON.stringify({ parcel, messages, changes, proposed })),
  };
}
export function selectedCorrections(preview, fields) {
  if (
    !Array.isArray(fields) ||
    !fields.length ||
    new Set(fields).size !== fields.length ||
    fields.some(
      (field) => !preview.changes.some((change) => change.field === field),
    )
  )
    return null;
  const patch = Object.fromEntries(
    fields.map((field) => [field, preview.proposed[field]]),
  );
  if (fields.includes("deadline"))
    for (const field of ["deadlinePrecision", "deadlineEvidence"])
      patch[field] = preview.proposed[field];
  return patch;
}
