/**
 * One heart, as its popup shows it. Evanthia, 17 Dec 2026: "when I click on a
 * heart on the map I cannot see what this place is about." A tooltip appeared
 * on hover only, which a tap on a laptop trackpad or a phone never shows.
 *
 * What it says: what the place is (its name, if OpenStreetMap has one, and its
 * kind), why that kind of place is on the map at all — attributed to people,
 * never the app's own claim — and the opening hours exactly as mapped, never
 * parsed into "open now" (see `opening_hours` in CLAUDE.md).
 *
 * Plain markup: it renders inside a Leaflet popup on both maps.
 */

import { SAFE_SPOTS, type Spot } from "@/lib/layers";

const KIND = new Map(SAFE_SPOTS.map((kind) => [kind.id, kind]));

export default function PlaceCard({ spot }: { spot: Spot }) {
  const kind = KIND.get(spot.kind);
  return (
    <div className="report-card place-card">
      <b>{spot.name ?? kind?.label ?? spot.label}</b>
      <span>{kind?.label ?? spot.label}</span>
      {kind?.note && <span>{kind.note}</span>}
      <span>
        {spot.openingHours ? <>Opening hours, as mapped: <i>{spot.openingHours}</i></> : "Opening hours are not mapped."}
      </span>
      <span className="muted">On the map because some people feel safer near this kind of place, where others are around or help can be asked for. You can change which types are shown in the side panel.</span>
    </div>
  );
}
