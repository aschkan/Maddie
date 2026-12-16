"use client";

/**
 * Board 02's map: three routes told apart by COLOUR ONLY — every line solid,
 * the same width; the selected one at full opacity, the others at 80% (meeting
 * of 25 Nov 2026: no line style, nothing that makes one route look
 * recommended). Where two routes share a street they are drawn SIDE BY SIDE,
 * a few pixels apart, so three options read as three from start to
 * destination rather than one route that turns into another.
 *
 * The ends are labelled "Start" and "Destination" — not A and B, which
 * collided with Route A and Route B. Both can be set by a tap and dragged.
 *
 * Lighting is drawn only where it was loaded, and that area is OUTLINED, so an
 * empty street outside it is not read as dark, and a lit map inside it is not
 * read as "lit everywhere".
 *
 * Meeting of 4 Dec 2026 — the map is PASSIVE. "If I click on the map, don't
 * assume … it can be very accidental clicking." A tap on the map or on a route
 * does nothing; the routes are chosen in the table ("there is when you can
 * play with interactivity"). Choosing one there centres the map on it and
 * fades the other two; choosing it again brings back all three. The only
 * things that answer a tap here are the safety reports (to read the story —
 * which also appears in "What people said"), the hearts (what the place is,
 * 17 Dec 2026), and, only after "Set on map" was pressed, the one tap that
 * places an end.
 *
 * 17 Dec 2026 (Angelos): pointing at "Lighting" or "Parks & underpasses" in
 * the chart below draws those stretches here for as long as the pointer stays
 * (`focus`), and moving the distance slider draws that distance as a band
 * (`buffer`). Both start in the chart or the panel; the map stays passive.
 *
 * Layers, bottom to top (`PANES`): busy-area shading, lighting, routes, hearts,
 * safety reports. Moving along the timeline still moves the cursor here.
 */

import { Fragment, useEffect, useMemo, useState } from "react";
import { Circle, CircleMarker, MapContainer, Marker, Pane, Polyline, Popup, Rectangle, Tooltip, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { Basemap, barIcon, BUSY_AREA_M, heartIcon, PANES, reportStyle, Resizer, ScaleBar, textIcon } from "@/components/mapBits";
import PlaceCard from "@/components/PlaceCard";
import ReportCard from "@/components/ReportCard";
import { routeChipHtml } from "@/components/RouteChip";
import { rankOf, type ImportanceKey } from "@/lib/importance";
import type { TripEnd } from "@/lib/cities";
import { subPath } from "@/lib/evidence";
import type { LitWay, Spot } from "@/lib/layers";
import type { LatLng, Route } from "@/lib/osrm";
import { CROWD, LIGHT, NIGHTLIFE, PARK, pick, PLACE, ROUTE_INK, ROUTE_UNSELECTED_OPACITY, SELECTION, TRIP, UNLIT, type Tone } from "@/lib/palette";
import type { Report } from "@/lib/reports";

interface Props {
  tone: Tone;
  centre: LatLng;
  from: TripEnd;
  to: TripEnd;
  routes: Route[];
  hidden: boolean[];
  /** The route chosen in the table, or null: all three at full strength. */
  selected: number | null;
  highlight: LatLng[];
  litWays: LitWay[];
  places: Spot[];
  reports: Report[];
  /** Busy streets and squares — drawn as faint AREA shading at the bottom. */
  busy: Spot[];
  /** Bars, pubs and cafés — small brown crosses. */
  bars: Spot[];
  /** The fixed order of the shades. */
  order: readonly ImportanceKey[];
  onTiles: (ok: boolean) => void;
  /** Which end the NEXT tap puts down — null: a tap on the map does nothing. */
  placing: "A" | "B" | null;
  onPlace: (letter: "A" | "B", point: LatLng) => void;
  /** Where lighting was loaded — outlined, because nothing is drawn outside it. */
  lightArea: { south: number; west: number; north: number; east: number } | null;
  /** The point being looked at, as a fraction along the selected route. */
  cursor: number | null;
  /** A report dot was tapped: its story also goes to "What people said". */
  onPickReport?: (report: Report) => void;
  /**
   * What the chart is pointing at, drawn on the map for a moment (Angelos,
   * 17 Dec 2026 — Komoot's elevation profile): unlit / unknown-lighting
   * stretches, park stretches and underpasses, on every route shown.
   */
  focus?: FocusMarks | null;
  /** While the distance slider moves: that distance drawn as a band round each route. */
  buffer?: number | null;
}

export interface FocusMarks {
  lines: { path: LatLng[]; kind: "unlit" | "unknown" | "park" }[];
  points: LatLng[];
}

/** Pixels between two routes drawn along the same street. */
const ROUTE_GAP_PX = 5;

/**
 * A path moved sideways by `offsetPx` screen pixels — so routes that share a
 * street sit next to each other instead of on top of one another. Recomputed
 * on every zoom, because a pixel is a different distance at each.
 */
function offsetPath(map: L.Map, path: LatLng[], offsetPx: number): [number, number][] {
  if (offsetPx === 0 || path.length < 2) return path.map((p) => [p.lat, p.lng]);
  const pts = path.map((p) => map.latLngToLayerPoint([p.lat, p.lng]));
  const normals = pts.map((_, k) => {
    const a = pts[Math.max(0, k - 1)]!;
    const b = pts[Math.min(pts.length - 1, k + 1)]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    return len > 0 ? { x: -(b.y - a.y) / len, y: (b.x - a.x) / len } : null;
  });
  return pts.map((p, k) => {
    const normal = normals[k] ?? normals.find((n) => n !== null) ?? { x: 0, y: 0 };
    const at = map.layerPointToLatLng(L.point(p.x + normal.x * offsetPx, p.y + normal.y * offsetPx));
    return [at.lat, at.lng] as [number, number];
  });
}

function Routes({ routes, hidden, selected, tone }: {
  routes: Route[]; hidden: boolean[]; selected: number | null; tone: Tone;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const shownKey = routes.map((_, i) => (hidden[i] ? "" : String(i))).join(",");
  const paths = useMemo(
    () => {
      const shown = routes.map((_, i) => i).filter((i) => !hidden[i]);
      return routes.map((route, i) => {
        const slot = shown.indexOf(i);
        return offsetPath(map, route.path, slot < 0 ? 0 : (slot - (shown.length - 1) / 2) * ROUTE_GAP_PX);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- zoom changes the pixel offset; shownKey captures `hidden`
    [map, routes, zoom, shownKey],
  );
  const shown = routes.map((_, i) => i).filter((i) => !hidden[i]);
  // The selected route is drawn last, on top; the others fade while it is chosen.
  const order = selected === null ? shown : shown.filter((i) => i !== selected).concat(shown.includes(selected) ? [selected] : []);
  return (
    <>
      {order.map((i) => (
        <Polyline
          key={`${i}-${zoom}-${selected === null ? "all" : i === selected}`}
          positions={paths[i]!}
          pathOptions={{
            color: pick(ROUTE_INK[i] ?? ROUTE_INK[2]!, tone),
            weight: selected === i ? 5.5 : 4.5,
            opacity: selected === null || i === selected ? 1 : ROUTE_UNSELECTED_OPACITY,
            lineCap: "round",
            lineJoin: "round",
          }}
          interactive={false}
        />
      ))}
    </>
  );
}

/** The point a fraction of the way along a path, by length. */
function pointAlong(path: LatLng[], at: number): LatLng | null {
  const part = subPath(path, 0, Math.max(0.0001, Math.min(1, at)));
  return part[part.length - 1] ?? null;
}

/** A tap places an end ONLY while "Set on map" is armed; otherwise the map ignores taps. */
function Taps({ placing, onPlace }: { placing: "A" | "B" | null; onPlace: Props["onPlace"] }) {
  const map = useMap();
  useEffect(() => {
    map.getContainer().classList.toggle("placing", placing !== null);
  }, [map, placing]);
  useMapEvents({ click: (event) => { if (placing) onPlace(placing, { lat: event.latlng.lat, lng: event.latlng.lng }); } });
  return null;
}

function Fit({ routes, from, to, selected }: { routes: Route[]; from: TripEnd; to: TripEnd; selected: number | null }) {
  const map = useMap();
  const key = routes.map((route) => route.path.length).join("|") + from.label + to.label;
  useEffect(() => {
    const points = routes.length > 0 ? routes.flatMap((route) => route.path) : [from.point, to.point];
    const bounds = L.latLngBounds(points.map((point) => [point.lat, point.lng] as [number, number]));
    if (!bounds.isValid()) return;
    // Fit to the trip whenever the routes change. (This used to move only when
    // the trip no longer fitted, because re-fitting made the map jump between
    // the tap for A and the tap for B. Ends are now set one deliberate tap at a
    // time, so the routes can fill the map again.)
    map.fitBounds(bounds, { padding: [28, 28] });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` captures what matters
  }, [map, key]);
  // Chosen in the table: centre on that route. Chosen again (null): back to all three.
  useEffect(() => {
    const picked = selected === null ? routes : routes[selected] ? [routes[selected]!] : [];
    const points = picked.flatMap((route) => route.path);
    if (points.length < 2) return;
    const bounds = L.latLngBounds(points.map((point) => [point.lat, point.lng] as [number, number]));
    if (bounds.isValid()) map.flyToBounds(bounds, { padding: [30, 30], duration: 0.5 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a change of selection moves the map
  }, [map, selected]);
  return null;
}

/** Metres per screen pixel at this zoom and latitude (Web Mercator, 256 px tiles). */
function metresPerPixel(zoom: number, lat: number): number {
  return (40075016.686 * Math.cos((lat * Math.PI) / 180)) / 2 ** (zoom + 8);
}

/**
 * The report distance, drawn: a band `radius` metres either side of each route
 * shown, only while the slider moves (Angelos, 17 Dec 2026: "a visual
 * indication of the corresponding spatial buffer"). Blue, because blue is what
 * you picked. A line's width is in pixels, so it is recomputed on zoom.
 */
function Buffer({ routes, hidden, selected, radius, tone }: {
  routes: Route[]; hidden: boolean[]; selected: number | null; radius: number; tone: Tone;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const lat = map.getCenter().lat;
  const weight = Math.max(2, (2 * radius) / metresPerPixel(zoom, lat));
  return (
    <>
      {routes.map((route, i) => (hidden[i] || (selected !== null && i !== selected) ? null : (
        <Polyline
          key={`buf-${i}-${zoom}-${radius}`}
          positions={route.path.map((p) => [p.lat, p.lng] as [number, number])}
          pathOptions={{ color: pick(SELECTION, tone), weight, opacity: 0.4, lineCap: "round", lineJoin: "round" }}
          interactive={false}
        />
      )))}
    </>
  );
}

/** Where along a path to hang its label: a point a fraction of the way. */
function along(path: LatLng[], fraction: number): LatLng {
  return path[Math.min(path.length - 1, Math.max(0, Math.round((path.length - 1) * fraction)))]!;
}

export default function CompareMap(props: Props) {
  const { tone, routes, selected } = props;
  const trip = pick(TRIP, tone);
  const heart = heartIcon(pick(PLACE, tone), 15);
  const chosen = selected === null ? undefined : routes[selected];
  const cursorPoint = chosen && props.cursor !== null ? pointAlong(chosen.path, props.cursor) : null;
  const ranked = useMemo(
    () => props.reports.map((report) => ({ report, rank: rankOf(report, props.order) })).sort((a, b) => b.rank - a.rank),
    [props.reports, props.order],
  );

  return (
    <MapContainer
      center={[props.centre.lat, props.centre.lng]}
      zoom={13}
      zoomControl={false}
      preferCanvas
      className="map"
    >
      <Basemap tone={tone} onFail={() => props.onTiles(false)} onOk={() => props.onTiles(true)} />
      <Resizer />
      <Fit routes={routes} from={props.from} to={props.to} selected={selected} />

      {/* Busy streets and squares: an AREA, faintly, under everything. */}
      <Pane name="busy" style={{ zIndex: PANES.busy }}>
        {props.busy.map((spot) => (
          <Circle
            key={spot.id}
            center={[spot.point.lat, spot.point.lng]}
            radius={BUSY_AREA_M}
            pathOptions={{ stroke: false, fillColor: pick(CROWD, tone), fillOpacity: tone === "night" ? 0.22 : 0.2 }}
            interactive={false}
          />
        ))}
      </Pane>
      <Taps placing={props.placing} onPlace={props.onPlace} />

      {/* Lighting in its own pane UNDER the routes, the places and the reports. */}
      <Pane name="lighting" style={{ zIndex: PANES.lighting }}>
        {props.litWays.map((way) => (
          <Polyline
            key={way.id}
            positions={way.path.map((point) => [point.lat, point.lng])}
            pathOptions={{ color: pick(LIGHT, tone), weight: 1.6, opacity: 0.5 }}
            interactive={false}
          />
        ))}
        {props.lightArea && (
          <Rectangle
            bounds={[[props.lightArea.south, props.lightArea.west], [props.lightArea.north, props.lightArea.east]]}
            pathOptions={{ color: trip, weight: 1.5, opacity: 0.55, dashArray: "6 6", fill: false }}
            interactive={false}
          />
        )}
      </Pane>

      {props.highlight.length > 1 && (
        <Polyline
          positions={props.highlight.map((point) => [point.lat, point.lng])}
          pathOptions={{ color: pick(SELECTION, tone), weight: 16, opacity: 0.28, lineCap: "butt" }}
          interactive={false}
        />
      )}

      {props.buffer != null && <Buffer routes={routes} hidden={props.hidden} selected={selected} radius={props.buffer} tone={tone} />}

      {/* What the chart points at — UNDER the route lines, as a wide band, so the route stays readable. */}
      {props.focus?.lines.map((line, k) => (
        <Polyline
          key={`focus-${k}`}
          positions={line.path.map((p) => [p.lat, p.lng] as [number, number])}
          pathOptions={{
            // Unknown is the unlit grey, DASHED — the hatch's own grey vanishes on the grey basemap.
            color: pick(line.kind === "park" ? PARK : UNLIT, tone),
            weight: 14,
            opacity: line.kind === "unknown" ? 0.55 : 0.75,
            dashArray: line.kind === "unknown" ? "5 6" : undefined,
            lineCap: "butt",
          }}
          interactive={false}
        />
      ))}

      <Routes routes={routes} hidden={props.hidden} selected={selected} tone={tone} />

      {props.focus?.points.map((point, k) => (
        <Marker key={`under-${k}`} position={[point.lat, point.lng]} icon={textIcon("<span>∩</span>", "under-mark")} interactive={false} zIndexOffset={700} />
      ))}

      {routes.map((route, i) => (props.hidden[i] || (selected !== null && i !== selected) ? null : (
        <Marker
          key={`label-${i}-${i === selected}`}
          position={(() => { const p = along(route.path, 0.3 + i * 0.2); return [p.lat, p.lng] as [number, number]; })()}
          icon={textIcon(routeChipHtml(i, selected === null || i === selected), "route-label")}
          interactive={false}
          zIndexOffset={i === selected ? 600 : 500}
        />
      )))}

      {cursorPoint && (
        <CircleMarker
          center={[cursorPoint.lat, cursorPoint.lng]}
          radius={8}
          pathOptions={{ color: trip, weight: 3, fillColor: tone === "night" ? "#0f172a" : "#ffffff", fillOpacity: 1 }}
          interactive={false}
        />
      )}

      {props.places.map((spot) => (
        <Marker key={spot.id} position={[spot.point.lat, spot.point.lng]} icon={heart} bubblingMouseEvents={false}>
          <Tooltip direction="top" offset={[0, -5]}>{spot.name ? `${spot.name} · ${spot.label}` : spot.label}</Tooltip>
          <Popup closeButton={false} className="report-pop" offset={[0, -6]}>
            <PlaceCard spot={spot} />
          </Popup>
        </Marker>
      ))}

      {props.bars.map((spot) => (
        <Marker key={spot.id} position={[spot.point.lat, spot.point.lng]} icon={barIcon(pick(NIGHTLIFE, tone))} bubblingMouseEvents>
          <Tooltip direction="top" offset={[0, -4]}>{spot.name ? `${spot.name} · ${spot.label}` : spot.label}</Tooltip>
        </Marker>
      ))}

      {/* Safety reports ON TOP — tap one to read its story. Lightest first, so the darker sit over them. */}
      <Pane name="reports" style={{ zIndex: PANES.reports }}>
        {ranked.map(({ report, rank }) => {
          const style = reportStyle(rank, tone);
          return (
            <CircleMarker
              key={report.id}
              center={[report.point.lat, report.point.lng]}
              radius={style.radius}
              pathOptions={{ ...style.pathOptions, bubblingMouseEvents: false }}
              eventHandlers={{ click: () => props.onPickReport?.(report) }}
            >
              <Popup closeButton={false} className="report-pop" offset={[0, -4]}>
                <ReportCard report={report} />
              </Popup>
            </CircleMarker>
          );
        })}
      </Pane>

      {[{ end: props.from, letter: "A", word: "Start" }, { end: props.to, letter: "B", word: "Destination" }].map(({ end, letter, word }) => (
        <Fragment key={letter}>
          <CircleMarker
            center={[end.point.lat, end.point.lng]}
            interactive={false}
            radius={7}
            pathOptions={{ color: tone === "night" ? "#0f172a" : "#ffffff", weight: 2, fillColor: trip, fillOpacity: 1 }}
          />
          <Marker
            position={[end.point.lat, end.point.lng]}
            icon={textIcon(`<span><b>${word}</b>${escape(end.label)}</span>`, `end-label end-${letter.toLowerCase()}`)}
            draggable
            eventHandlers={{
              dragend: (event) => {
                const at = (event.target as L.Marker).getLatLng();
                props.onPlace(letter as "A" | "B", { lat: at.lat, lng: at.lng });
              },
            }}
          />
        </Fragment>
      ))}

      <ScaleBar />
    </MapContainer>
  );
}

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
