import React, { useEffect, useRef, useState } from "react";
import {
  Archive,
  ArrowUpRight,
  CheckCheck,
  ChevronRight,
  CircleAlert,
  Clock3,
  MapPin,
  Package,
  Send,
  Settings,
  Truck,
} from "lucide-react";
import { api } from "./api.js";
import { inbox, parcelGroup, parcelStatus } from "./inbox.js";
import { pickupPlace } from "./location.js";
import { passDeadline } from "./pickup-pass.js";
import PickupPass from "./PickupPass.jsx";

const tabs = {
  places: [MapPin, "Místa"],
  parcels: [Package, "Balíčky"],
  settings: [Settings, "Nastavení"],
};
const categories = {
  pickup: [Package, "K vyzvednutí"],
  send: [Send, "Odeslat"],
  transit: [Truck, "Na cestě"],
  review: [CircleAlert, "Ke kontrole"],
};

function ParcelRow({ parcel: p, byPlace, now, onPass, onDetails, stale }) {
  const group = parcelGroup(p, now);
  const ready = group === "pickup";
  const location = pickupPlace(p.location);
  const source = p.source || p.carrier || p.title || "Zásilka";
  const stop = byPlace
    ? location?.box !== location?.label && location?.box
    : location?.label;
  const transit = !byPlace && group === "transit" && p.direction === "incoming";
  const subtitle = [
    p.owner,
    stale &&
      new Date(p.lastEventAt).toLocaleDateString("cs-CZ", {
        timeZone: "Europe/Prague",
      }),
    stale && p.source === "Vinted" && p.title !== "Zásilka z Vinted"
      ? p.title
      : stop || (transit ? p.contents?.summary || p.title : p.carrier),
  ]
    .filter((value) => value && value !== source)
    .join(" · ");
  const status = parcelStatus(p, now);
  const showDate = ready || (!byPlace && group === "send" && p.deadline);
  return (
    <button
      className="parcel-row"
      onClick={() => (ready ? onPass(p.id) : onDetails(p))}
    >
      <span>
        <strong>{source}</strong>
        {subtitle}
      </span>
      <span className={showDate ? "deadline" : ""}>
        {showDate ? passDeadline(p, now) : transit ? p.carrier : status}
        {ready && !p.pickupCode && <small>Chybí kód</small>}
        {ready && !byPlace && !location && <small>Chybí místo</small>}
      </span>
      <ChevronRight size={18} />
    </button>
  );
}

function Places({ places, renderRow, busy, onCollect }) {
  return places.map(({ key, label, parcels, pickups }) => (
    <section key={key} className={label ? "card" : "card muted"}>
      <h2>
        {label ? (
          <a
            href={
              "https://www.google.com/maps/search/?api=1&query=" +
              encodeURIComponent(label)
            }
            target="_blank"
            rel="noreferrer"
            aria-label={"Mapa: " + label}
          >
            <MapPin /> {label} <ArrowUpRight />
          </a>
        ) : (
          <>
            <Package /> Zatím bez místa
          </>
        )}
      </h2>
      {parcels.map(renderRow)}
      {onCollect && label && pickups.length > 1 && pickups.length <= 50 && (
        <button
          className="group-action"
          disabled={busy}
          onClick={() => onCollect(pickups)}
        >
          <CheckCheck size={19} /> Potvrdit vyzvednutí ({pickups.length})
        </button>
      )}
    </section>
  ));
}

export default function Inbox({
  parcels,
  page,
  setPage,
  demo,
  onPatch,
  openParcel,
  onError,
  refresh,
  children,
}) {
  const [now, setNow] = useState(Date.now);
  const { places, passes, sections, stale, history } = inbox(parcels, now);
  const staleSet = new Set(stale);
  const [passId, setPassId] = useState(() =>
    page === "parcels" && window.matchMedia("(max-width: 600px)").matches
      ? (passes[0]?.id ?? null)
      : null,
  );
  const [batch, setBatch] = useState(null);
  const [busy, setBusy] = useState(false);
  const heading = useRef(null);
  const index = passes.findIndex((p) => p.id === passId);
  const showingPass = index >= 0;
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!showingPass) {
      setPassId(null);
      window.scrollTo(0, 0);
      heading.current?.focus({ preventScroll: true });
    }
  }, [page, showingPass]);

  async function collectGroup(pickups) {
    setBusy(true);
    try {
      const result = await api("/parcels/collect-group", {
        method: "POST",
        body: JSON.stringify(
          pickups
            ? { action: "collect", ids: pickups.map((p) => p.id) }
            : { ...batch, action: "undo" },
        ),
      });
      setBatch(pickups ? result : null);
      await refresh();
    } catch (e) {
      if (e.status === 409 || e.status === 404) await refresh();
      onError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function navigate(tab) {
    setPassId(null);
    setPage(tab);
    window.scrollTo(0, 0);
  }
  function renderRow(parcel) {
    return (
      <ParcelRow
        key={parcel.id}
        parcel={parcel}
        stale={staleSet.has(parcel)}
        byPlace={page === "places"}
        now={now}
        onPass={setPassId}
        onDetails={openParcel}
      />
    );
  }

  return (
    <>
      <main>
        {showingPass ? (
          <PickupPass
            passes={passes}
            index={index}
            select={setPassId}
            onDetails={openParcel}
            onCollect={async (parcel, patch) => {
              setBusy(true);
              try {
                return await onPatch(parcel, patch);
              } finally {
                setBusy(false);
              }
            }}
            now={now}
            demo={demo}
          />
        ) : (
          <div className="screen">
            <header className="screen-heading">
              <h1 tabIndex={-1} ref={heading}>
                {tabs[page][1]}
              </h1>
              {demo && <span>Ukázka</span>}
            </header>
            {page === "settings" ? (
              children
            ) : (
              <>
                {batch && (
                  <div className="notice" role="status">
                    Vyzvednutí potvrzeno ({batch.ids.length}).
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => collectGroup(null)}
                    >
                      Vrátit vyzvednutí
                    </button>
                  </div>
                )}
                {!places.length && (page === "places" || !stale.length) && (
                  <div className="card empty">
                    <Package size={32} />
                    <h2>Žádné aktivní balíčky</h2>
                    {stale.length > 0 && (
                      <p>
                        Starší zásilky najdete v záložce Balíčky pod Bez
                        aktualizace.
                      </p>
                    )}
                    <p>Nové zásilky se objeví po přijetí e-mailu.</p>
                  </div>
                )}
                {page === "places" ? (
                  <Places
                    places={places}
                    renderRow={renderRow}
                    busy={busy}
                    onCollect={demo ? null : collectGroup}
                  />
                ) : (
                  <>
                    {Object.entries(categories).map(
                      ([key, [Icon, title]]) =>
                        sections[key].length > 0 && (
                          <section
                            key={key}
                            className={key === "pickup" ? "card" : "card muted"}
                          >
                            <h2>
                              <Icon />
                              {title}
                              <span>{sections[key].length}</span>
                            </h2>
                            {sections[key].map(renderRow)}
                          </section>
                        ),
                    )}
                    {stale.length > 0 && (
                      <details className="card muted history">
                        <summary>
                          <Clock3 />
                          Bez aktualizace <span>{stale.length}</span>
                        </summary>
                        <p className="fine-print">
                          Aspoň 14 dní bez nové zprávy. Vyřízené zásilky můžete
                          v detailu označit jako hotové.
                        </p>
                        {stale.map(renderRow)}
                      </details>
                    )}
                    {history.length > 0 && (
                      <details className="card muted history">
                        <summary>
                          <Archive />
                          Vyřízené <span>{history.length}</span>
                        </summary>
                        {history.map(renderRow)}
                      </details>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        )}
      </main>
      <nav aria-label="Hlavní navigace">
        {Object.entries(tabs).map(([key, [Icon, title]]) => (
          <button
            key={key}
            disabled={busy}
            aria-current={page === key ? "page" : undefined}
            onClick={() => navigate(key)}
          >
            <Icon />
            {title}
          </button>
        ))}
      </nav>
    </>
  );
}
