import { ShieldCheck } from "lucide-react";
import React, { useState } from "react";
import { api } from "./api.js";
const date = (value) =>
  new Intl.DateTimeFormat("cs-CZ", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Prague",
  }).format(new Date(value));
export default function DataProtection({ settings, demo, onSaved, onError }) {
  const [busy, setBusy] = useState(false);
  const protection = settings?.dataProtection;
  if (demo)
    return (
      <details name="preferences">
        <summary>
          <ShieldCheck />
          <span>
            Data a zálohy<small>Uchování zpráv a obnova dat</small>
          </span>
        </summary>
        <p>
          Po přihlášení můžete nastavit denní šifrovanou zálohu a dobu uchování
          e-mailů.
        </p>
      </details>
    );
  if (!protection) return null;
  const { config, status } = protection;
  async function save(patch) {
    setBusy(true);
    try {
      await api("/data-protection", {
        method: "PUT",
        body: JSON.stringify({ ...config, ...patch }),
      });
      await onSaved();
    } catch (e) {
      onError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details name="preferences">
      <summary>
        <ShieldCheck />
        <span>
          Data a zálohy
          <small>
            {status?.ok
              ? "Ověřeno"
              : status
                ? "Vyžaduje kontrolu"
                : "Čeká na první zálohu"}
          </small>
        </span>
      </summary>
      <fieldset className="preference-options" disabled={busy}>
        <label>
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => save({ enabled: e.target.checked })}
          />{" "}
          Denní šifrovaná záloha
        </label>
        <p>
          Uchováváme 14 posledních ověřených záloh na serveru. Každou
          kontrolujeme obnovením databáze a konfigurace. Kopie mimo server
          vyžaduje samostatné nastavení.
        </p>
        {status?.ok && (
          <p>
            Obnova ověřena: {date(status.verifiedAt)} · {status.parcelCount}{" "}
            zásilek
            {Date.now() - Date.parse(status.at) > 2 * 86400000
              ? " · Záloha je starší než dva dny"
              : ""}
          </p>
        )}
        {status && !status.ok && (
          <p className="notice warning">{status.error}</p>
        )}
        <label>
          Obsah e-mailů v aplikaci
          <select
            value={config.retentionDays}
            onChange={(e) => save({ retentionDays: Number(e.target.value) })}
          >
            <option value="0">Ponechat</option>
            {[30, 90, 180, 365].map((days) => (
              <option key={days} value={days}>
                Odstranit po {days} dnech od importu
              </option>
            ))}
          </select>
        </label>
        <small>
          Odstraní pouze text e-mailů a podklady pro nové parsování. Balíčky,
          stav, kódy a data potvrzení zůstanou. Původní schránku neměníme. Obsah
          může ještě zůstat ve starších zálohách. Odstraňování probíhá po
          úspěšné denní záloze; při vypnutém zálohování neprobíhá.
        </small>
        <button
          className="button secondary"
          onClick={async () => {
            setBusy(true);
            try {
              await api("/backup", { method: "POST" });
              await onSaved();
            } catch (e) {
              onError(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Zálohovat a ověřit nyní
        </button>
      </fieldset>
    </details>
  );
}
