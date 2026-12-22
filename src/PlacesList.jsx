import React, { useEffect, useRef } from "react";
import {
  ArrowUpRight,
  ChevronRight,
  MapPin,
  Package,
  SlidersHorizontal,
} from "lucide-react";
import { pickupPlace } from "./location.js";
import { passDeadline } from "./pickup-pass.js";
import { readyForPickup } from "./places.js";
import { reviewIssues } from "./parcel-review.js";
import "./places.css";

function status(parcel, now) {
  if (reviewIssues(parcel, now).length) return "Ke kontrole";
  if (parcel.status === "to_send") return "Odeslat";
  if (parcel.status === "ready" && parcel.direction === "outgoing")
    return "U příjemce k vyzvednutí";
  if (parcel.status === "in_transit")
    return parcel.direction === "outgoing" ? "Odesláno" : "Na cestě";
  return "Ke kontrole";
}

export default function PlacesList({
  places,
  now,
  demo,
  onFilters,
  onPass,
  onDetails,
}) {
  const heading = useRef(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current.focus({ preventScroll: true });
  }, []);

  return (
    <div className="places-list">
      <header>
        <h1 tabIndex={-1} ref={heading}>
          Místa
        </h1>
        {demo && <small>Ukázka</small>}
        <button onClick={onFilters}>
          <SlidersHorizontal size={18} /> Filtry
        </button>
      </header>
      {!places.length && <p>Zatím žádné aktivní zásilky.</p>}
      {places.map(({ key, label, parcels }) => (
        <section key={key} className={label ? "place-stop" : "place-pending"}>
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
                <MapPin size={21} /> {label} <ArrowUpRight size={20} />
              </a>
            ) : (
              <>
                <Package size={20} /> Zatím bez místa
              </>
            )}
          </h2>
          {parcels.map((parcel) => {
            const ready = readyForPickup(parcel, now);
            const box = pickupPlace(parcel.location)?.box;
            const source =
              parcel.source || parcel.carrier || parcel.title || "Zásilka";
            const subtitle = [
              parcel.owner,
              box && box !== label ? box : parcel.carrier,
            ]
              .filter((value) => value && value !== source)
              .join(" · ");
            return (
              <button
                key={parcel.id}
                className="place-parcel"
                onClick={() => (ready ? onPass(parcel.id) : onDetails(parcel))}
              >
                <span>
                  <strong>{source}</strong>
                  {subtitle}
                </span>
                <span className={ready ? "place-time" : "place-status"}>
                  {ready ? passDeadline(parcel, now) : status(parcel, now)}
                  {ready && !parcel.pickupCode && <small>Chybí kód</small>}
                </span>
                <ChevronRight size={18} />
              </button>
            );
          })}
        </section>
      ))}
    </div>
  );
}
