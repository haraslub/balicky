import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Copy,
  MoreHorizontal,
  Package,
} from "lucide-react";
import { pickupPlace } from "./location.js";
import { displayCode, passDeadline, sameStop } from "./pickup-pass.js";
import "./pickup-pass.css";

export default function PickupPass({
  passes,
  index,
  select,
  onDetails,
  onCollect,
  now,
  demo,
}) {
  const [saving, setSaving] = useState(false);
  const [copyState, setCopyState] = useState(null);
  const touch = useRef(null);
  const panel = useRef(null);
  const parcel = passes[index];
  const place = pickupPlace(parcel.location);
  const next = passes[(index + 1) % passes.length];
  const code = parcel.pickupCode;
  const showLocker = place && (place.box?.length || 0) <= 20;
  const merchant = parcel.source || parcel.carrier || parcel.title || "Zásilka";

  useEffect(() => {
    panel.current.focus({ preventScroll: true });
    const theme = document.querySelector('meta[name="theme-color"]');
    const original = theme.content;
    theme.content = "#0e302a";
    return () => {
      theme.content = original;
    };
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    setCopyState(null);
  }, [parcel.id]);
  useEffect(() => {
    if (!copyState) return;
    const timeout = setTimeout(() => setCopyState(null), 2400);
    return () => clearTimeout(timeout);
  }, [copyState]);

  function move(step) {
    if (!saving)
      select(passes[(index + step + passes.length) % passes.length].id);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopyState("copied");
    } catch {
      setCopyState("manual");
    }
  }
  async function collect() {
    setSaving(true);
    try {
      if (await onCollect(parcel, { collected: true })) {
        select(passes.length > 1 ? next.id : null);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      className="pickup-pass"
      tabIndex={-1}
      ref={panel}
      aria-label="Kódy k vyzvednutí"
      onKeyDown={(event) => {
        if (!saving && event.key === "Escape") select(null);
        if (event.key === "ArrowRight") move(1);
        if (event.key === "ArrowLeft") move(-1);
      }}
    >
      <header className="pass-header">
        <button onClick={() => select(null)} disabled={saving}>
          <ChevronLeft size={27} /> Balíčky
        </button>
        <span aria-live="polite" aria-atomic="true">
          {index + 1} ze {passes.length}
        </span>
        <button
          aria-label="Detail zásilky"
          disabled={saving}
          onClick={() => onDetails(parcel)}
        >
          <MoreHorizontal size={29} />
        </button>
      </header>
      <article
        className="pass-ticket"
        aria-label={merchant}
        onTouchStart={({ touches }) => {
          touch.current = touches.length === 1 ? touches[0] : null;
        }}
        onTouchCancel={() => {
          touch.current = null;
        }}
        onTouchEnd={({ changedTouches }) => {
          if (!touch.current) return;
          const dx = changedTouches[0].clientX - touch.current.clientX;
          const dy = changedTouches[0].clientY - touch.current.clientY;
          touch.current = null;
          if (Math.abs(dx) > Math.max(50, Math.abs(dy) * 1.5))
            move(dx < 0 ? 1 : -1);
        }}
      >
        <div className="pass-meta">
          <Package size={36} />
          <h1 className={merchant.length > 14 ? "long-merchant" : undefined}>
            {merchant}
          </h1>
          <span>{parcel.owner || "Nepřiřazeno"}</span>
        </div>
        <div className="pass-place">
          {showLocker && (
            <img src="/pickup-locker.png" width="540" height="400" alt="" />
          )}
          <div>
            <h2>{place?.box || parcel.carrier}</h2>
            {place ? (
              <a
                href={
                  "https://www.google.com/maps/search/?api=1&query=" +
                  encodeURIComponent(place.label)
                }
                target="_blank"
                rel="noreferrer"
              >
                {place.label}
                <ArrowUpRight size={20} />
              </a>
            ) : (
              <span>Místo neznámé</span>
            )}
            <div className="pass-deadline">
              <Clock size={21} />
              {passDeadline(parcel, now)}
            </div>
          </div>
        </div>
        <div className="pass-code">
          {code ? (
            <>
              <span>Kód pro vyzvednutí</span>
              <strong style={{ "--digits": Math.max(6, code.length) }}>
                {displayCode(code)}
              </strong>
              <button onClick={copy} aria-live="polite">
                {copyState === "copied" ? <Check /> : <Copy size={21} />}
                {copyState === "copied"
                  ? "Kód zkopírován"
                  : copyState === "manual"
                    ? "Podržte kód a zkopírujte ho ručně"
                    : "Kopírovat kód"}
              </button>
            </>
          ) : (
            <>
              <strong>Kód chybí</strong>
              <button onClick={() => onDetails(parcel)}>
                Zkontrolovat detail <ChevronRight />
              </button>
            </>
          )}
        </div>
      </article>
      {passes.length > 1 && (
        <>
          <div role="group" className="pass-pages" aria-label="Vybrat balíček">
            {passes.length <= 6 ? (
              passes.map((item, i) => (
                <button
                  key={item.id}
                  disabled={saving}
                  aria-label={"Balíček " + (i + 1)}
                  aria-current={index === i ? "true" : undefined}
                  onClick={() => select(item.id)}
                >
                  <Circle size={10} fill="currentColor" />
                </button>
              ))
            ) : (
              <>
                <button
                  aria-label="Předchozí balíček"
                  disabled={saving}
                  onClick={() => move(-1)}
                >
                  <ChevronLeft />
                </button>
                <button
                  aria-label="Další balíček"
                  disabled={saving}
                  onClick={() => move(1)}
                >
                  <ChevronRight />
                </button>
              </>
            )}
          </div>
          <button
            className="pass-next"
            disabled={saving}
            onClick={() => move(1)}
          >
            <ArrowRight size={27} />
            <span>
              <b>
                {sameStop(parcel, next)
                  ? "Další na stejné adrese"
                  : "Další balíček"}
              </b>
              {[
                next.source,
                pickupPlace(next.location)?.box || next.carrier,
                next.owner,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <ChevronRight size={27} />
          </button>
        </>
      )}
      <footer>
        {demo && <small>Ukázkový režim</small>}
        <button className="pass-confirm" disabled={saving} onClick={collect}>
          <Check size={26} />
          {saving ? "Ukládám…" : "Potvrdit vyzvednutí"}
        </button>
      </footer>
    </section>
  );
}
