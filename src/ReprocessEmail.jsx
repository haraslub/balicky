import React, { useState } from "react";
import { api } from "./api.js";
const labels = { pickupCode: "Kód", location: "Místo", deadline: "Termín" };
export default function ReprocessEmail({ parcel, onApplied }) {
  const [preview, setPreview] = useState(null),
    [fields, setFields] = useState([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function run(action) {
    setBusy(true);
    setError("");
    try {
      const result = await api(`/parcels/${parcel.id}/reprocess`, {
        method: "POST",
        body: JSON.stringify({ action, token: preview?.token, fields }),
      });
      if (action === "preview") {
        setPreview(result);
        setFields(result.changes.map((c) => c.field));
      } else await onApplied();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="parcel-edit">
      <summary>Znovu zpracovat e-maily</summary>
      <button
        className="button secondary"
        disabled={busy}
        onClick={() => run("preview")}
      >
        Zobrazit návrh změn
      </button>
      {preview && (
        <>
          {preview.changes.length ? (
            preview.changes.map((change) => (
              <label
                key={change.field}
                style={{ display: "block", margin: "12px 0" }}
              >
                <input
                  type="checkbox"
                  checked={fields.includes(change.field)}
                  onChange={(e) =>
                    setFields(
                      e.target.checked
                        ? [...fields, change.field]
                        : fields.filter((f) => f !== change.field),
                    )
                  }
                />
                {labels[change.field]}: {change.before || "Chybí"} →{" "}
                {change.after}
              </label>
            ))
          ) : (
            <p>Žádné nové údaje.</p>
          )}
          {!!preview.changes.length && (
            <button
              className="button secondary"
              disabled={busy || !fields.length}
              onClick={() => run("apply")}
            >
              Použít vybrané změny
            </button>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  );
}
