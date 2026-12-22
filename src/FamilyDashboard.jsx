import PlacesList from "./PlacesList.jsx";
import { groupByPlace, readyForPickup } from "./places.js";
import PickupPass from "./PickupPass.jsx";
import { api } from "./api.js";
import { reviewIssues } from "./parcel-review.js";
import React, { useEffect, useState } from "react";
import {
  Package,
  MapPin,
  Copy,
  Check,
  Clock,
  AlarmClock,
  Maximize2,
  RefreshCw,
  ChevronRight,
  Bell,
  MoreHorizontal,
} from "lucide-react";
import { effectiveDeadline, pickupUrgency } from "./deadline.js";
import { pickupPlace } from "./location.js";
const labels = {
  ready: "Vyzvednout",
  outgoing: "Odeslat",
  all: "Vše",
  collected: "Vyzvednuto",
  transit: "Na cestě",
  archive: "Vyřízené",
  review: "Ke kontrole",
};
const primaryFilters = ["ready", "outgoing", "all"];
const secondaryFilters = ["collected", "transit", "archive", "review"];
const stateLabels = {
  ready: "K vyzvednutí",
  to_send: "K odeslání",
  in_transit: "Na cestě",
  unknown: "Ke kontrole",
  collected: "Vyzvednuto",
  returned: "Vráceno",
};
const expired = (p) =>
  ["ready", "to_send"].includes(p.status) &&
  effectiveDeadline(p) !== null &&
  effectiveDeadline(p) < Date.now();
const date = (p) =>
  p.deadline && ["ready", "to_send"].includes(p.status)
    ? new Intl.DateTimeFormat("cs-CZ", {
        day: "numeric",
        month: "numeric",
        ...(p.deadlinePrecision === "time"
          ? { hour: "2-digit", minute: "2-digit" }
          : {}),
        timeZone: "Europe/Prague",
      }).format(new Date(p.deadline))
    : null;
export default function FamilyDashboard({
  parcels,
  settings,
  filter,
  setFilter,
  openParcel,
  onPatch,
  refresh,
  onSync,
  onNotifications,
  busy,
  onError,
  demo,
  viewer,
}) {
  const [batch, setBatch] = useState(null);
  const [collecting, setCollecting] = useState(false);
  async function collectGroup(group, undo = false) {
    setCollecting(true);
    try {
      const result = await api("/parcels/collect-group", {
        method: "POST",
        body: JSON.stringify(
          undo
            ? { ...batch, action: "undo" }
            : { action: "collect", ids: group.parcels.map((p) => p.id) },
        ),
      });
      setBatch(undo ? null : result);
      await refresh();
    } catch (e) {
      onError(e.message);
    } finally {
      setCollecting(false);
    }
  }
  const [moreFilters, setMoreFilters] = useState(false);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const active = parcels.filter(
    (p) => !p.archived && !["collected", "returned"].includes(p.status),
  );
  const closed = parcels.filter(
    (p) => p.archived || ["collected", "returned"].includes(p.status),
  );
  const places = groupByPlace(active, now);
  const passes = places.flatMap((place) => place.pickups);
  const [passId, setPassId] = useState(() =>
    filter === "places" ? (passes[0]?.id ?? null) : null,
  );
  const passIndex = passes.findIndex((parcel) => parcel.id === passId);
  const showPlaces = filter === "places";
  useEffect(() => {
    if (!showPlaces) return;
    const theme = document.querySelector('meta[name="theme-color"]');
    const original = theme.content;
    theme.content = "#0e302a";
    return () => {
      theme.content = original;
    };
  }, [showPlaces]);

  if (showPlaces && passIndex >= 0)
    return (
      <PickupPass
        passes={passes}
        index={passIndex}
        select={setPassId}
        onDetails={openParcel}
        onCollect={onPatch}
        now={now}
        demo={demo}
      />
    );

  if (showPlaces)
    return (
      <PlacesList
        places={places}
        now={now}
        demo={demo}
        onFilters={() => setFilter(passes.length ? "ready" : "all")}
        onPass={setPassId}
        onDetails={openParcel}
      />
    );

  const matches = (p, key) =>
    key === "review"
      ? reviewIssues(p, now).length > 0
      : key === "ready"
        ? readyForPickup(p, now)
        : key === "outgoing"
          ? p.status === "to_send" && p.direction === "outgoing"
          : key === "collected"
            ? p.status === "collected"
            : key === "transit"
              ? p.status === "in_transit" ||
                (p.status === "ready" && p.direction === "outgoing")
              : true;
  const isHistory = filter === "archive" || filter === "collected";
  const base = isHistory ? closed : active;
  const count = (key) =>
    (secondaryFilters.includes(key) && key !== "transit" && key !== "review"
      ? closed
      : active
    ).filter((p) => matches(p, key)).length;
  const filterButton = (key) => (
    <button
      key={key}
      className={filter === key ? "selected" : ""}
      aria-pressed={filter === key}
      onClick={() => setFilter(key)}
    >
      {labels[key]}
      <span>{count(key)}</span>
    </button>
  );
  const visible = base
    .filter((p) => matches(p, filter))
    .sort(
      (a, b) =>
        (a.status === "ready" && !expired(a) ? -1 : 0) -
          (b.status === "ready" && !expired(b) ? -1 : 0) ||
        (Date.parse(a.deadline) || Infinity) -
          (Date.parse(b.deadline) || Infinity),
    );
  const groups = new Map();
  for (const p of visible) {
    const pickup = readyForPickup(p, now);
    const place = pickup ? pickupPlace(p.location) : null;
    const key = place ? place.key : "single:" + p.id;
    if (!groups.has(key))
      groups.set(key, { location: place?.label || null, parcels: [] });
    groups.get(key).parcels.push(p);
  }
  return (
    <div className="family-dashboard">
      <header className="family-heading">
        <h1>
          {isHistory
            ? labels[filter]
            : viewer?.admin === false
              ? "Moje balíčky"
              : "Balíčky"}
        </h1>
        <div className="family-heading-actions">
          <button
            className="icon-button"
            aria-label="Upozornění"
            onClick={onNotifications}
          >
            <Bell size={20} />
          </button>
          <button
            className="icon-button"
            aria-label="Obnovit zásilky"
            disabled={busy}
            onClick={onSync}
          >
            <RefreshCw size={20} className={busy ? "spin" : ""} />
          </button>
        </div>
      </header>
      <div className="family-filters primary-filters" aria-label="Stav zásilky">
        <button onClick={() => setFilter("places")}>
          <MapPin size={17} /> Místa
        </button>
        {primaryFilters.map(filterButton)}
        <button
          className={secondaryFilters.includes(filter) ? "selected" : ""}
          aria-label="Další filtry"
          aria-expanded={moreFilters}
          aria-controls="extra-parcel-filters"
          onClick={() => setMoreFilters(!moreFilters)}
        >
          <MoreHorizontal size={20} />
        </button>
      </div>
      {moreFilters && (
        <div
          id="extra-parcel-filters"
          className="family-filters secondary-filters"
          aria-label="Další stavy zásilky"
        >
          {secondaryFilters.map(filterButton)}
        </div>
      )}
      {isHistory && (
        <p className="archive-caption">
          {filter === "collected"
            ? "Vyzvednuté a doručené zásilky."
            : "Dokončené, vrácené a archivované zásilky."}
        </p>
      )}
      <div className="family-connection">
        <span className={settings?.agentmail?.connected ? "live-dot" : ""} />
        {demo
          ? "Ukázka rodinného přehledu"
          : settings?.agentmail?.connected
            ? "Živé aktualizace"
            : settings?.agentmail
              ? "Obnovuji spojení"
              : settings?.mailbox
                ? "E-mail připojen"
                : "Připojte e-mail v Nastavení"}
      </div>
      {batch && (
        <div className="notice">
          {batch.ids.length} zásilek označeno jako vyzvednuté.{" "}
          <button
            className="text-button"
            disabled={collecting}
            onClick={() => collectGroup(null, true)}
          >
            Vrátit vyzvednutí
          </button>
        </div>
      )}
      {!visible.length && (
        <div className="family-empty">
          <Package size={36} />
          <h2>{active.length ? "Žádné výsledky" : "Zatím žádné balíčky"}</h2>
          <p>
            {active.length
              ? "Zkuste jiný filtr."
              : "Objeví se po přijetí e-mailu o zásilce."}
          </p>
        </div>
      )}
      {[...groups.entries()].map(([key, group]) => (
        <section
          className="pickup-group"
          key={key}
          aria-label={group.location || "Zásilka"}
        >
          {group.location && (
            <div className="pickup-group-heading">
              <MapPin size={18} />
              <div>
                <h2>{group.location}</h2>
                <span>{group.parcels.length} k vyzvednutí</span>
              </div>
              <a
                aria-label={"Mapa: " + group.location}
                href={
                  "https://www.google.com/maps/search/?api=1&query=" +
                  encodeURIComponent(group.location)
                }
                target="_blank"
                rel="noreferrer"
              >
                Mapa ↗
              </a>
            </div>
          )}
          {group.location && group.parcels.length > 1 && !demo && (
            <button
              className="button secondary group-collect"
              disabled={collecting}
              onClick={() => collectGroup(group)}
            >
              Potvrdit vyzvednutí všech ({group.parcels.length})
            </button>
          )}
          {group.parcels.map((p) => {
            const issues = reviewIssues(p, now);
            const urgency = pickupUrgency(p, now);
            return (
              <article
                className={"family-card" + (isHistory ? " is-closed" : "")}
                key={p.id}
              >
                <button
                  className="family-card-main"
                  onClick={() => openParcel(p)}
                >
                  <div>
                    {issues.length > 0 && (
                      <span className="review-badge" title={issues.join(" · ")}>
                        Ke kontrole
                      </span>
                    )}
                    <div className="parcel-meta">
                      <span>{p.owner || "Nepřiřazeno"}</span>
                      <span>{p.carrier}</span>
                      <span className={"parcel-direction " + p.direction}>
                        {p.direction === "outgoing"
                          ? "↗ Odchozí"
                          : p.direction === "incoming"
                            ? "↙ Příchozí"
                            : "Směr neznámý"}
                      </span>
                      <span
                        className={
                          "parcel-source" + (!p.source ? " unknown" : "")
                        }
                        aria-label={"Zdroj: " + (p.source || "Neznámý zdroj")}
                      >
                        {p.source || "Neznámý zdroj"}
                      </span>
                    </div>
                    <h3>{p.contents?.summary || p.title || "Zásilka"}</h3>
                    {group.location && p.location && (
                      <p>{pickupPlace(p.location)?.box}</p>
                    )}
                    <div className={"parcel-state " + p.status}>
                      {p.archived
                        ? "Archivováno"
                        : expired(p)
                          ? "Termín uplynul · ověřit stav"
                          : p.status === "ready" && p.direction === "outgoing"
                            ? "Čeká na příjemce"
                            : p.status === "in_transit" &&
                                p.direction === "outgoing"
                              ? "Odesláno"
                              : p.status === "collected" &&
                                  p.direction === "outgoing"
                                ? "Doručeno příjemci"
                                : stateLabels[p.status]}
                      {!isHistory && date(p) && (
                        <strong> · do {date(p)}</strong>
                      )}
                    </div>
                    {urgency && (
                      <span
                        className={`pickup-urgency ${urgency.level}`}
                        aria-label={`Do konce vyzvednutí ${urgency.label.toLocaleLowerCase("cs")}`}
                      >
                        {urgency.level === "critical" ? (
                          <AlarmClock size={14} aria-hidden="true" />
                        ) : (
                          <Clock size={14} aria-hidden="true" />
                        )}
                        {urgency.label}
                      </span>
                    )}
                  </div>
                  {isHistory ? (
                    <Check size={20} aria-label="Vyřízeno" />
                  ) : (
                    <ChevronRight size={20} />
                  )}
                </button>
                {!isHistory &&
                  p.status === "ready" &&
                  p.direction === "incoming" && (
                    <div className="family-card-actions">
                      <button
                        className="code-button"
                        disabled={!p.pickupCode}
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(p.pickupCode);
                          } catch {
                            onError("Kód můžete zkopírovat v detailu zásilky.");
                          }
                        }}
                        aria-label={"Kopírovat kód " + (p.source || p.carrier)}
                      >
                        <Copy size={16} />
                        <strong>{p.pickupCode || "Kód chybí"}</strong>
                      </button>
                      {filter === "ready" && (
                        <button
                          className="expand-pass"
                          aria-label={
                            "Zobrazit kartu – " + (p.source || p.carrier)
                          }
                          onClick={() => {
                            setFilter("places");
                            setPassId(p.id);
                          }}
                        >
                          <Maximize2 size={18} />
                        </button>
                      )}
                      <button
                        className="picked-button"
                        onClick={() => onPatch(p, { collected: true })}
                      >
                        <Check size={17} />
                        Potvrdit vyzvednutí
                      </button>
                    </div>
                  )}
                {p.manualPickup && (
                  <button
                    className="text-button"
                    onClick={() => onPatch(p, { collected: false })}
                  >
                    Vrátit mezi nevyzvednuté
                  </button>
                )}
              </article>
            );
          })}
        </section>
      ))}
    </div>
  );
}
