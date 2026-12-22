import React from "react";
const date = (value) =>
  value
    ? new Intl.DateTimeFormat("cs-CZ", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Europe/Prague",
      }).format(new Date(value))
    : "Zatím neproběhla";
export default function ImportHealth({ settings }) {
  if (!settings?.importHealth) return null;
  const { lastSuccessfulSync, issues } = settings.importHealth;
  const stale =
    lastSuccessfulSync && Date.now() - Date.parse(lastSuccessfulSync) > 3600000;
  const failed = settings.lastSync?.ok === false || settings.agentmail?.error;
  return (
    <details className="settings-card import-health">
      <summary>
        E-mail ·{" "}
        {failed
          ? "Kontrola se nezdařila"
          : stale
            ? "Delší dobu bez kontroly"
            : "Stav importu"}
      </summary>
      <p>Poslední úspěšná kontrola: {date(lastSuccessfulSync)}</p>
      {failed && (
        <p className="notice warning">
          {settings.agentmail?.error || settings.lastSync?.error}
        </p>
      )}
      {stale && (
        <p className="notice warning">
          Poslední kontrola je starší než hodinu. Zkontrolujte spojení.
        </p>
      )}
      {settings.mailWarning && (
        <p className="notice warning">{settings.mailWarning}</p>
      )}
      <h3>Nerozpoznané zprávy ({issues.length})</h3>
      <p className="fine-print">
        Poslední zprávy s předmětem o zásilce. Přeposílání, chybějící číslo nebo
        nejednoznačné potvrzení mohou vyžadovat kontrolu v původní schránce.
      </p>
      {issues.length ? (
        issues.map((issue) => (
          <div className="source-message" key={issue.id}>
            <strong>{issue.subject}</strong>
            <p>
              {issue.sender} · {date(issue.receivedAt)}
            </p>
            <small>{issue.reason}</small>
          </div>
        ))
      ) : (
        <p>
          Žádné zaznamenané problémy. Diagnostika sleduje nové importy od této
          aktualizace.
        </p>
      )}
    </details>
  );
}
