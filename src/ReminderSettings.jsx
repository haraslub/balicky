import React, { useState } from "react";
import { api } from "./api.js";
export default function ReminderSettings({ settings, onSaved, onError }) {
  const prefs = settings?.reminderPreferences || {
    enabled: true,
    arrival: true,
    hours: [24, 4],
    overdue: true,
  };
  const [busy, setBusy] = useState(false);
  async function save(patch) {
    setBusy(true);
    try {
      await api("/reminder-preferences", {
        method: "PUT",
        body: JSON.stringify({ ...prefs, ...patch }),
      });
      await onSaved();
    } catch (e) {
      onError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="source-message">
      <summary>Kdy připomenout</summary>
      <fieldset disabled={busy} className="preference-options">
        <label>
          <input
            type="checkbox"
            checked={prefs.enabled}
            onChange={(e) => save({ enabled: e.target.checked })}
          />{" "}
          Připomínky pro můj účet
        </label>
        <label>
          <input
            type="checkbox"
            checked={prefs.arrival}
            onChange={(e) => save({ arrival: e.target.checked })}
          />{" "}
          Nově připravený balíček
        </label>
        {[48, 24, 4, 1].map((h) => (
          <label key={h}>
            <input
              type="checkbox"
              checked={prefs.hours.includes(h)}
              onChange={(e) =>
                save({
                  hours: e.target.checked
                    ? [...prefs.hours, h]
                    : prefs.hours.filter((x) => x !== h),
                })
              }
            />{" "}
            {h} {h === 1 ? "hodinu" : h === 4 ? "hodiny" : "hodin"} před
            termínem
          </label>
        ))}
        <label>
          <input
            type="checkbox"
            checked={prefs.overdue}
            onChange={(e) => save({ overdue: e.target.checked })}
          />{" "}
          Kontrola po uplynutí termínu
        </label>
        <small>
          Nastavení platí pro všechna má přihlášená zařízení. Bez známého
          termínu lze připomenout pouze nový balíček.
        </small>
      </fieldset>
    </details>
  );
}
