import { isTerminal } from "../shared/parcel-status.js";
import { pickupUrgency } from "./deadline.js";
import { parcelStatus } from "./inbox.js";
import { reviewIssues, statusEvidence } from "./parcel-review.js";
import PickupCode from "./PickupCode.jsx";
import ReprocessEmail from "./ReprocessEmail.jsx";
import React from "react";
import { X, ExternalLink, Copy, Mail, Archive } from "lucide-react";
import { ParcelFamilyFields } from "./FamilySettings.jsx";
export default function ParcelDetails({
  selected,
  detailRef,
  setSelected,
  session,
  settings,
  patchParcel,
  demo,
  dateLabel,
  setToast,
  messages,
  archive,
  refresh,
}) {
  const evidence = statusEvidence(selected, messages);
  const issues = reviewIssues(selected);
  const urgency =
    !selected.archived && !selected.manualDoneAt && pickupUrgency(selected);
  return (
    <div className="modal-backdrop" onClick={() => setSelected(null)}>
      <dialog
        ref={detailRef}
        onCancel={() => setSelected(null)}
        className="detail-panel"
        aria-labelledby="detail-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape") setSelected(null);
        }}
      >
        <div className="detail-top">
          <strong>
            {selected.carrier} · {parcelStatus(selected, Date.now())}
          </strong>
          <button
            autoFocus
            className="icon-button"
            aria-label="Zavřít detail"
            onClick={() => setSelected(null)}
          >
            <X size={21} />
          </button>
        </div>
        <h2 id="detail-title">
          {selected.contents?.summary || selected.title || selected.source}
        </h2>
        <p>
          {selected.owner || "Nepřiřazeno"} ·{" "}
          {selected.direction === "outgoing"
            ? "Odchozí zásilka"
            : selected.direction === "incoming"
              ? "Příchozí zásilka"
              : "Směr neznámý"}
        </p>
        {selected.contents ? (
          <section aria-label="Obsah zásilky">
            <h3>Obsah podle objednávky</h3>
            <ul>
              {selected.contents.items.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
            <p className="fine-print">{selected.contents.evidence}</p>
            {selected.contents.note && (
              <p className="notice warning">{selected.contents.note}</p>
            )}
          </section>
        ) : (
          selected.status === "ready" && (
            <p className="fine-print">Obsah zatím není z e-mailů známý.</p>
          )
        )}
        {!selected.archived && !isTerminal(selected.status) && (
          <button
            className="button secondary"
            onClick={() =>
              patchParcel(selected, {
                done: !selected.manualDoneAt,
                lastEventAt: selected.lastEventAt,
              })
            }
          >
            {selected.manualDoneAt
              ? "Zrušit označení jako hotové"
              : "Označit jako hotové"}
          </button>
        )}
        {selected.manualPickup && (
          <button
            className="button secondary"
            onClick={() => patchParcel(selected, { collected: false })}
          >
            Vrátit vyzvednutí
          </button>
        )}
        <p className="fine-print" aria-live="polite">
          {evidence.kind === "manual"
            ? `Označeno ručně · ${dateLabel(evidence.at)}`
            : evidence.kind === "email"
              ? `Potvrzeno e-mailem · ${dateLabel(evidence.at)} · ${evidence.subject}`
              : evidence.kind === "user_message"
                ? "Podle vámi dodané zprávy · čas přijetí není známý."
                : "Potvrzující e-mail zatím není dostupný."}
        </p>
        {issues.length > 0 && (
          <div className="notice warning">
            {issues.map((issue) => (
              <p key={issue}>{issue}</p>
            ))}
          </div>
        )}
        {demo && <p className="notice">Toto je smyšlená ukázková zásilka.</p>}
        {!selected.manualDoneAt && selected.reviewReasons.length > 0 && (
          <div className="notice warning">
            {selected.reviewReasons.map((r) => (
              <p key={r}>{r}</p>
            ))}
          </div>
        )}
        <dl>
          <dt>
            Termín {selected.status === "to_send" ? "odeslání" : "vyzvednutí"}
          </dt>
          <dd>
            {selected.deadline
              ? dateLabel(selected.deadline, selected.deadlinePrecision)
              : "Zatím neuveden"}
            {urgency && <small>{urgency.label}</small>}
            {selected.deadlinePrecision === "date" && (
              <small>Přesný čas není v e-mailu uveden.</small>
            )}
          </dd>
          <dt>Místo</dt>
          <dd>
            {selected.location || "Zatím neuvedeno"}
            {selected.location && (
              <a
                className="map-link"
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selected.location)}`}
                target="_blank"
                rel="noreferrer"
              >
                Otevřít mapu <ExternalLink size={14} />
              </a>
            )}
          </dd>
          {selected.openingHours && (
            <>
              <dt>Otevírací doba</dt>
              <dd>{selected.openingHours}</dd>
            </>
          )}
          <dt>Sledovací číslo</dt>
          <dd className="tracking">
            {selected.tracking || "V e-mailu nebylo rozpoznáno"}
          </dd>
        </dl>
        {selected.pickupCode && (
          <div className="pickup-code">
            <span>Kód pro vyzvednutí</span>
            <div>
              <PickupCode>{selected.pickupCode}</PickupCode>
              <button
                className="icon-button"
                aria-label="Kopírovat kód"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(selected.pickupCode);
                    setToast("Kód zkopírován.");
                  } catch {
                    setToast("Kód můžete vybrat a zkopírovat ručně.");
                  }
                }}
              >
                <Copy size={20} />
              </button>
            </div>
          </div>
        )}
        {session?.viewer?.admin !== false && (
          <ParcelFamilyFields
            key={"family-" + selected.id}
            parcel={selected}
            members={settings?.family || []}
            onSave={(patch) => patchParcel(selected, patch)}
          />
        )}
        {session?.viewer?.admin !== false &&
          (settings?.family || [])
            .filter((member) => member.name !== selected.owner)
            .map((member) => {
              const shared = (selected.sharedWith || []).includes(member.name);
              return (
                <button
                  key={member.name}
                  className="button secondary"
                  onClick={() =>
                    patchParcel(selected, {
                      sharedWith: shared
                        ? selected.sharedWith.filter(
                            (name) => name !== member.name,
                          )
                        : [...(selected.sharedWith || []), member.name],
                    })
                  }
                >
                  {shared
                    ? `Zrušit sdílení s ${member.name}`
                    : `Sdílet s ${member.name}`}
                </button>
              );
            })}
        {!!selected.sharedWith?.length && (
          <p>Sdíleno: {selected.sharedWith.join(", ")}</p>
        )}
        {session?.viewer?.admin !== false && !demo && (
          <ReprocessEmail
            key={"reprocess-" + selected.id}
            parcel={selected}
            onApplied={async () => {
              await refresh();
              setSelected(null);
              setToast("Vybrané údaje byly aktualizovány.");
            }}
          />
        )}
        <details>
          <summary>Zdrojové zprávy</summary>
          {messages.length ? (
            messages.map((m) => (
              <details className="source-message" key={m.fingerprint}>
                <summary>
                  <Mail size={16} />
                  <span>
                    {m.subject}
                    <small>
                      {m.kind === "user_message"
                        ? "Dodáno uživatelem"
                        : dateLabel(m.receivedAt)}
                    </small>
                  </span>
                </summary>
                <pre>
                  {m.sourceText ||
                    "Obsah e-mailu odstraněn podle nastavení uchovávání. Stav a datum zůstávají uložené."}
                </pre>
              </details>
            ))
          ) : (
            <p className="fine-print">
              {demo
                ? "Ukázka: skutečný e-mail se zde zobrazí po připojení schránky."
                : "Načítám zdrojové zprávy…"}
            </p>
          )}
        </details>
        <button
          className="button secondary full-width"
          onClick={() => archive(selected)}
        >
          <Archive size={16} />
          {selected.archived ? "Obnovit z archivu" : "Archivovat zásilku"}
        </button>
        <p className="fine-print">
          Archivace skryje zásilku a zastaví její připomínky. Nemění stav u
          dopravce.
        </p>
      </dialog>
    </div>
  );
}
