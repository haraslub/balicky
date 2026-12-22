import { Users } from "lucide-react";
import React, { useState } from "react";
export function FamilySettings({ settings, onSaved, onError, demo }) {
  const [members, setMembers] = useState(
      (settings?.family || []).map((m) => ({
        name: m.name,
        emails: m.emails.join(", "),
      })),
    ),
    [busy, setBusy] = useState(false);
  return (
    <details name="preferences">
      <summary>
        <Users />
        <span>
          Rodina<small>Jména a e-mailové adresy</small>
        </span>
      </summary>
      <p>
        Podle e-mailu přiřadíme balíček členu rodiny. Přidání jména samo o sobě
        neuděluje přístup.
      </p>
      {!demo && (
        <>
          <form
            onSubmit={async (e) => {
              e.preventDefault();

              setBusy(true);
              try {
                await fetchFamily(members);
                await onSaved();
              } catch (e) {
                onError(e.message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {members.map((member, index) => (
              <div className="member-row" key={index}>
                <label>
                  Jméno
                  <input
                    required
                    maxLength={40}
                    value={member.name}
                    onChange={(e) =>
                      setMembers(
                        members.map((m, i) =>
                          i === index ? { ...m, name: e.target.value } : m,
                        ),
                      )
                    }
                  />
                </label>
                <label>
                  E-maily, oddělené čárkou
                  <input
                    value={member.emails}
                    onChange={(e) =>
                      setMembers(
                        members.map((m, i) =>
                          i === index ? { ...m, emails: e.target.value } : m,
                        ),
                      )
                    }
                  />
                </label>
                <button
                  type="button"
                  className="text-button"
                  onClick={() =>
                    setMembers(members.filter((_, i) => i !== index))
                  }
                >
                  Odebrat
                </button>
              </div>
            ))}
            <button
              type="button"
              className="button secondary"
              disabled={members.length >= 12}
              onClick={() => setMembers([...members, { name: "", emails: "" }])}
            >
              + Člen rodiny
            </button>{" "}
            <button className="button primary" disabled={busy}>
              Uložit rodinu
            </button>
          </form>
        </>
      )}
    </details>
  );
}
async function fetchFamily(members) {
  const r = await fetch("/api/family", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      members: members.map((m) => ({
        name: m.name,
        emails: m.emails
          .split(",")
          .map((e) => e.trim())
          .filter(Boolean),
      })),
    }),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error);
}
export function ParcelFamilyFields({ parcel, members, onSave }) {
  const [owner, setOwner] = useState(parcel.owner || ""),
    [source, setSource] = useState(parcel.source || "");
  return (
    <details className="parcel-edit">
      <summary>Čí balíček · obchod</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ owner, source });
        }}
      >
        <label>
          Pro koho
          <input
            list="family-names"
            maxLength={80}
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            placeholder="Nepřiřazeno"
          />
          <datalist id="family-names">
            {members.map((m) => (
              <option key={m.name} value={m.name} />
            ))}
          </datalist>
        </label>
        <label>
          Obchod / tržiště
          <input
            maxLength={80}
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="Neuvedeno"
          />
        </label>
        <button className="button secondary">Uložit</button>
      </form>
    </details>
  );
}
