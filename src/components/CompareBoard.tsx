"use client";

/**
 * "Plan a route" — the LANDING page (`/`). From the supervisor meeting of
 * 4 Nov 2026: "You should start the tool with the easy thing … when I saw the
 * three routes, this was a sign. This works well." No tutorial: the three
 * routes are meant to say what the tool is for on their own.
 *
 * Three routes, NO SCORE, and no route recommended — "that's their decision"
 * (meeting of 25 Nov 2026). The routes differ by colour only.
 *
 * Version 5 — the meeting of 4 Dec 2026 (`docs/Maddie-Evidence-Dashboard.md`
 * § 9). The biggest change is the LAYOUT: everything a reader thinks with fits
 * on one laptop screen, no vertical scrolling.
 *
 *   * A SIDE PANEL on the left holds what is read once or twice and then
 *     known: what the data is (with an ⓘ for where it comes from), the key,
 *     and the checklists that decide what the map shows. The legend IS the
 *     filter — every mark has its show / don't show box beside its swatch.
 *   * The thinking area on the right: the trip, then the map beside "The
 *     routes in numbers", then "Compare the routes along the way" directly
 *     under them, with what people said along the chosen route beside it.
 *   * The TABLE is the control. Click a route's row: the map centres on it,
 *     the other two fade, the timeline outlines the same route, and the panel
 *     beside it lists what people said along it. Click it again: back to all
 *     three. The map itself ignores taps ("it can be very accidental").
 *   * "Presented in random order" — and they are (`presentationOrder`).
 *
 * The trade-off slider FILTERS — a route over the time budget is set aside —
 * and never re-scores.
 *
 * Routes come from the study RECORDING when the trip is one of Utrecht's
 * scenario trips (no network at all — `scenario.ts`), and live from OSRM and
 * Overpass, through this server, otherwise.
 */

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bike, CalendarDays, Car, ChevronDown, Clock, ExternalLink, Footprints, Info, MapPin, X } from "lucide-react";

import { SOURCE_LABEL, type Report } from "@/lib/reports";
import BoardHeader, { Sources } from "@/components/BoardHeader";
import { FactorBars, Swatch, type FactorColumn } from "@/components/charts";
import { useEvidence } from "@/components/EvidenceProvider";
import { DataNote, PlaceChecklist, ReportIcons, ReportKinds } from "@/components/Filters";
import PlaceField from "@/components/PlaceField";
import ReportCard from "@/components/ReportCard";
import RouteChip from "@/components/RouteChip";
import { MapHandle, useMapSize } from "@/components/MapSize";
import Story from "@/components/Story";
import Timeline from "@/components/Timeline";
import { PLACE_KINDS, useLiveLayers, useRecording } from "@/components/useMapData";
import { useRouteFacts } from "@/components/useRouteFacts";
import type { City, TripEnd } from "@/lib/cities";
import { lightAt } from "@/lib/daylight";
import {
  CROWD_KINDS, presentationOrder, REPORT_RADIUS_M, REPORT_RADIUS_RANGE, routeEvidence, routeLetter, subPath,
  summariseInterval, withinBudget, type RouteEvidence,
} from "@/lib/evidence";
import { boundsAround, distanceM } from "@/lib/geo";
import type { FocusMarks } from "@/components/CompareMap";
import { googleMapsLink } from "@/lib/handoff";
import { classOf, rankOf, type ImportanceKey } from "@/lib/importance";
import { EMPTY_LAYERS } from "@/lib/layers";
import { fetchRoutes, type LatLng, type Profile, type Route } from "@/lib/osrm";
import type { SampleRead } from "@/lib/overpass";
import { pick, ROUTE_INK } from "@/lib/palette";
import { recordedLeg, SCENARIO_DESTINATIONS, SCENARIO_PROFILES, SCENARIO_START } from "@/lib/scenario";

const CompareMap = dynamic(() => import("@/components/CompareMap"), {
  ssr: false,
  loading: () => <div className="map map-loading">Loading the map…</div>,
});

const MAX_ROUTES = 3;
const NO_ROUTES: Route[] = [];
const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
const MODES: { id: Profile; label: string; Icon: typeof Footprints }[] = [
  { id: "walking", label: "Walk", Icon: Footprints },
  { id: "cycling", label: "Cycle", Icon: Bike },
  { id: "driving", label: "Drive", Icon: Car },
];
const LIGHT_WORD = { day: "daylight", twilight: "dusk", night: "after dark" } as const;

const same = (a: TripEnd, b: TripEnd) => distanceM(a.point, b.point) < 30;

/** A point set on the map has no name until somebody searches; say where it is. */
const pinLabel = (point: LatLng) => `Pin ${point.lat.toFixed(4)}, ${point.lng.toFixed(4)}`;

export default function CompareBoard() {
  const { city } = useEvidence();
  return <CompareFor key={city.id} city={city} />;
}

function CompareFor({ city }: { city: City }) {
  const ev = useEvidence();
  const [from, setFrom] = useState<TripEnd>(city.trip.from);
  const [to, setTo] = useState<TripEnd>(city.trip.to);
  const [profile, setProfile] = useState<Profile>("walking");
  const [departure, setDeparture] = useState("21:00");
  const [date, setDate] = useState("2026-10-09");
  const [cursor, setCursor] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [brush, setBrush] = useState<[number, number] | null>(null);
  const [extra, setExtra] = useState(10);
  const [tilesOk, setTilesOk] = useState(true);
  const [placing, setPlacing] = useState<"A" | "B" | null>(null);
  const [showBusy, setShowBusy] = useState(true);
  const [showBars, setShowBars] = useState(false);
  const [radius, setRadius] = useState(REPORT_RADIUS_M);
  /** The report dot last tapped on the map — its story is shown in "What people said" too. */
  const [picked, setPicked] = useState<Report | null>(null);
  /** The timeline track the pointer is on: Lighting (0) and Parks (4) are drawn on the map. */
  const [track, setTrack] = useState<number | null>(null);
  /** The distance slider is being moved: show that distance as a band on the map. */
  const [sliding, setSliding] = useState(false);
  /** Which ⓘ in the side panel is open. */
  const [help, setHelp] = useState<"distance" | "time" | null>(null);
  // Evanthia, 18 Dec 2026: the map can be resized (width and height, desktop).
  const mapSize = useMapSize();
  const topRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLElement>(null);

  /** "Set on map", then ONE tap: that end moves, and the map goes passive again. */
  function place(letter: "A" | "B", point: LatLng) {
    const end = { label: pinLabel(point), point };
    if (letter === "A") setFrom(end);
    else setTo(end);
    reset();
    setPlacing(null);
  }

  function reset() {
    setPicked(null);
    setSelected(null);
    setCursor(null);
    setBrush(null);
  }

  /** The table's click: choose a route, or — the same one again — let go of it. */
  function toggleRoute(index: number | null) {
    setCursor(null);
    setBrush(null);
    setSelected((current) => (index === null || current === index ? null : index));
  }

  // The date is read in the browser: the page is prerendered, and a date
  // computed during that render is the build machine's.
  useEffect(() => {
    void (async () => {
      const now = new Date();
      setDate(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`);
    })();
  }, []);

  /* ── where the routes come from ─────────────────────────────────────── */
  const presets: TripEnd[] = city.scenario
    ? [SCENARIO_START, ...SCENARIO_DESTINATIONS].map((place) => ({ label: place.label, point: place.point }))
    : [city.trip.from, city.trip.to];
  const scenarioLeg = city.scenario && same(from, SCENARIO_START) && SCENARIO_PROFILES.includes(profile)
    ? SCENARIO_DESTINATIONS.find((place) => same(to, place)) ?? null
    : null;
  const { recording, error: recordingError } = useRecording(city.scenario);
  const recorded = useMemo(
    () => (scenarioLeg ? recordedLeg(recording, scenarioLeg.id, profile).slice(0, MAX_ROUTES) : []),
    [scenarioLeg, recording, profile],
  );

  const [liveRoutes, setLiveRoutes] = useState<Route[]>([]);
  const [routeError, setRouteError] = useState<string | null>(null);
  const [routing, setRouting] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      if (scenarioLeg) {
        setLiveRoutes([]);
        setRouteError(null);
        setRouting(false);
        return;
      }
      setRouting(true);
      const result = await fetchRoutes(from.point, to.point, profile, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setRouting(false);
      if (result.ok) {
        setLiveRoutes(result.routes.slice(0, MAX_ROUTES));
        setRouteError(null);
      } else {
        setLiveRoutes([]);
        setRouteError(result.error === "cancelled" ? null : result.error);
      }
    })();
    return () => controller.abort();
  }, [from, to, profile, scenarioLeg]);

  const live = useRouteFacts(scenarioLeg ? NO_ROUTES : liveRoutes);
  const fetched: Route[] = scenarioLeg ? recorded : liveRoutes;
  const fetchedReads: (SampleRead[] | null)[] = scenarioLeg ? recorded.map((route) => route.reads) : live.reads;
  // Presented in random order — shuffled per trip, so the quickest is not always "Route A".
  const shuffle = useMemo(
    () => presentationOrder(fetched.length, `${from.label}|${to.label}|${profile}`),
    [fetched.length, from.label, to.label, profile],
  );
  const routes = useMemo(() => shuffle.map((k) => fetched[k]!).filter(Boolean), [shuffle, fetched]);
  const reads = useMemo(() => shuffle.map((k) => fetchedReads[k] ?? null), [shuffle, fetchedReads]);

  const routeBox = useMemo(() => boundsAround(routes.flatMap((route) => route.path), 150), [routes]);
  const liveLayers = useLiveLayers(scenarioLeg ? null : routeBox, [...PLACE_KINDS, ...CROWD_KINDS], true);
  const layers = scenarioLeg ? recording?.layers ?? EMPTY_LAYERS : liveLayers.layers;
  const spots = useMemo(
    () => layers.spots.filter((spot) => PLACE_KINDS.includes(spot.kind) && ev.placeKinds.includes(spot.kind)),
    [layers.spots, ev.placeKinds],
  );
  const crowdSpots = useMemo(() => layers.spots.filter((spot) => CROWD_KINDS.includes(spot.kind)), [layers.spots]);
  // Where lighting was loaded. Nothing is drawn outside it, so it is outlined.
  const lightArea = useMemo(
    () => (scenarioLeg ? boundsAround(layers.litWays.flatMap((way) => way.path), 0) : routeBox),
    [scenarioLeg, layers.litWays, routeBox],
  );

  /* ── each route, decomposed ─────────────────────────────────────────── */
  // Every report is placed along the routes once; the checkboxes then decide
  // which are SHOWN, so the per-kind counts can say what an unticked box hides.
  const allEvidence = useMemo<(RouteEvidence | null)[]>(
    () => routes.map((route, i) => (reads[i] ? routeEvidence(route, reads[i], spots, ev.reports, crowdSpots, radius) : null)),
    [routes, reads, spots, ev.reports, crowdSpots, radius],
  );
  const shownSet = useMemo(() => new Set<ImportanceKey>(ev.shown), [ev.shown]);
  const isShown = useMemo(() => (report: Report) => shownSet.has(classOf(report)), [shownSet]);
  const evidence = useMemo<(RouteEvidence | null)[]>(
    () => allEvidence.map((e) => (e ? { ...e, reports: e.reports.filter((mark) => isShown(mark.item)) } : null)),
    [allEvidence, isShown],
  );
  const reportsOff = ev.shown.length === 0;
  const kindCounts = useMemo(() => {
    const ids = new Map<string, ImportanceKey>();
    for (const e of allEvidence) for (const mark of e?.reports ?? []) ids.set(mark.item.id, classOf(mark.item));
    const counts: Partial<Record<ImportanceKey, number>> = {};
    for (const key of ids.values()) counts[key] = (counts[key] ?? 0) + 1;
    return counts;
  }, [allEvidence]);

  const minutes = routes.map((route) => route.seconds / 60);
  const kept = withinBudget(minutes, extra);
  const hidden = kept.map((k) => !k);
  const chosen = selected !== null && selected < routes.length ? selected : null;
  const chosenEvidence = chosen === null ? null : evidence[chosen] ?? null;
  const chosenRoute = chosen === null ? undefined : routes[chosen];

  // Tell the other boards which route is selected — Explore measures to it.
  const routeKey = chosenRoute ? `${chosen}|${chosenRoute.path.length}|${from.label}|${to.label}` : "";
  useEffect(() => {
    void (async () => {
      if (!chosenRoute || chosen === null) return;
      ev.setRoute({ cityId: city.id, label: `Route ${routeLetter(chosen)}, ${from.label} to ${to.label}`, path: chosenRoute.path });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- routeKey captures the route
  }, [routeKey]);

  const summary = chosenEvidence ? summariseInterval(chosenEvidence, brush ? brush[0] : 0, brush ? brush[1] : 1) : null;
  const highlight = useMemo(
    () => (chosenRoute && brush ? subPath(chosenRoute.path, brush[0], brush[1]) : []),
    [chosenRoute, brush],
  );

  // Angelos, 17 Dec 2026: point at a chart row, see where it is on the map —
  // on EVERY route shown (or only the selected one), so they can be compared.
  const focus = useMemo<FocusMarks | null>(() => {
    if (track !== 0 && track !== 4) return null;
    const marks: FocusMarks = { lines: [], points: [] };
    routes.forEach((route, i) => {
      const e = evidence[i];
      if (!e || hidden[i] || (chosen !== null && i !== chosen)) return;
      if (track === 0) {
        for (const run of e.lighting) {
          if (run.value === "yes") continue;
          marks.lines.push({ path: subPath(route.path, run.from, run.to), kind: run.value === "no" ? "unlit" : "unknown" });
        }
      } else {
        for (const run of e.parks) marks.lines.push({ path: subPath(route.path, run.from, run.to), kind: "park" });
        for (const mark of e.underpasses) {
          const part = subPath(route.path, 0, Math.max(0.0001, mark.at));
          const at = part[part.length - 1];
          if (at) marks.points.push(at);
        }
      }
    });
    return marks;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hidden.join() stands for `hidden`
  }, [track, routes, evidence, chosen, hidden.join()]);

  const inks = routes.map((_, i) => pick(ROUTE_INK[i] ?? ROUTE_INK[2]!, ev.tone));
  const onMap = <T extends { item: { id: string } }>(of: (e: RouteEvidence) => readonly T[]) => {
    const ids = new Set<string>();
    evidence.forEach((e, i) => {
      if (!e || hidden[i] || (chosen !== null && i !== chosen)) return;
      for (const mark of of(e)) ids.add(mark.item.id);
    });
    return ids;
  };
  const nearReports = useMemo(() => {
    const ids = onMap((e) => e.reports);
    return ev.reports.filter((report) => ids.has(report.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onMap reads evidence, hidden and chosen
  }, [evidence, ev.reports, chosen, hidden.join()]);
  const nearBusy = useMemo(() => {
    const ids = onMap((e) => e.busy);
    return crowdSpots.filter((spot) => ids.has(spot.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  }, [evidence, crowdSpots, chosen, hidden.join()]);
  const nearBars = useMemo(() => {
    const ids = onMap((e) => e.nightlife);
    return crowdSpots.filter((spot) => ids.has(spot.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  }, [evidence, crowdSpots, chosen, hidden.join()]);
  const nearPlaces = useMemo(() => {
    const ids = onMap((e) => e.places);
    return spots.filter((spot) => ids.has(spot.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as above
  }, [evidence, spots, chosen, hidden.join()]);

  const count = (of: (e: RouteEvidence) => number) => evidence.map((e) => (e ? of(e) : null));
  // Same groups, same names, same order as the timeline's tracks (`TRACKS`).
  const columns: FactorColumn[] = [
    { group: "Duration", title: "Minutes", kind: "bar", values: routes.map((_, i) => minutes[i] ?? null), unit: " min" },
    { group: "Lighting", title: "lit · unlit · unknown", kind: "lighting", shares: evidence.map((e) => (e ? { lit: e.litPct, unlit: e.unlitPct, unknown: e.unknownPct } : null)) },
    { group: "♥ Places", title: "within 100 m", kind: "bar", values: count((e) => e.places.length) },
    {
      group: "Reported experiences", title: `within ${radius} m`, kind: "bar", values: count((e) => e.reports.length),
      hiddenNote: reportsOff ? "Hidden — no kind ticked" : undefined,
    },
    { group: "Crowd", title: "Busy streets", kind: "bar", values: count((e) => e.busy.length) },
    { group: "Crowd", title: "Bars & cafés", kind: "bar", values: count((e) => e.nightlife.length) },
    { group: "Parks & underpasses", title: "Park (m)", kind: "bar", values: count((e) => e.parklandM) },
    { group: "Parks & underpasses", title: "Underpasses", kind: "bar", values: count((e) => e.underpasses.length) },
  ];

  const sky = useMemo(() => {
    const at = new Date(`${date}T${departure}:00`);
    return Number.isFinite(at.getTime()) ? lightAt(at, from.point) : null;
  }, [date, departure, from.point]);

  const handoff = chosenRoute ? googleMapsLink(chosenRoute.path, profile) : null;
  const mode = MODES.find((m) => m.id === profile) ?? MODES[0]!;
  const reading = routes.length > 0 && evidence.some((e) => e === null);

  return (
    <main className="board compare">
      <BoardHeader
        title="Urban routes and perceived safety"
        note={<>Maddie helps you explore and compare urban routes based on factors that may influence your sense of safety. However, we would much rather live in a world where Maddie is unnecessary and every woman can move freely and safely through her city.</>}
      />

      {/* ── the side panel: what the data is, the key, and what to show ── */}
      <aside className="side-panel" aria-label="The data, the key and what the map shows">
        <section className="side-sec">
          <h2 className="side-title">Reported safety experiences <ReportIcons /></h2>
          <DataNote />
          {/* Evanthia's own sentence (email, 11 Dec 2026), plus what "direct" means here. Angelos (13 Dec) read dark as more severe without the legend: that goes into the evaluation, not into a new wording. */}
          <p className="side-hint">Darker shades show more direct experiences: harassment is mentioned, or it happened to the person. They do not show greater severity or risk. Select below the categories you want to explore.</p>
          <ReportKinds counts={kindCounts} />
          <p className="side-hint">Click a dot on the map to read the experience shared about that location.</p>
          <h3 className="side-sub">Distance from route <HelpButton open={help === "distance"} label="distance from route" onClick={() => setHelp(help === "distance" ? null : "distance")} /></h3>
          {help === "distance" && (
            <div className="info-pop">
              <p>Only experiences reported within this distance of a route are counted in the table and the chart, and drawn on the map. The default is {REPORT_RADIUS_M} m; a wider distance also takes in the surrounding streets.</p>
              <p>While you move the slider, a blue band on the map shows the distance.</p>
            </div>
          )}
          <label className="slider compact-slider">
            <span>Include experiences within</span>
            <b>{radius} m</b>
            <input
              type="range"
              min={REPORT_RADIUS_RANGE[0]}
              max={REPORT_RADIUS_RANGE[1]}
              step={25}
              value={radius}
              onChange={(e) => { setRadius(Number(e.target.value)); setSliding(true); }}
              onPointerDown={() => setSliding(true)}
              onPointerUp={() => setSliding(false)}
              onFocus={() => setSliding(true)}
              onBlur={() => setSliding(false)}
              aria-label="How far from a route a reported safety experience is still included"
            />
          </label>
        </section>

        <section className="side-sec">
          <h2 className="side-title"><span className="heart">♥</span> Places some people find safe</h2>
          <p className="side-hint">Some people feel safer near places such as stations, pharmacies and supermarkets, where they may find other people or seek help. Choose which types of places you consider helpful for your own safety.</p>
          <PlaceChecklist />
        </section>

        <section className="side-sec">
          <h2 className="side-title">Street lighting</h2>
          <span className="legend-row"><i className="sw sw-line" style={{ background: "var(--lit)" }} /> Streets with lighting</span>
          <span className="legend-row"><Swatch colour="var(--unlit)" /> Streets without lighting</span>
          <span className="legend-row"><Swatch colour="" hatch /> Streets with unknown lighting conditions</span>
          <span className="legend-row"><span className="area-swatch" aria-hidden /> <span>Dashed outline: area where street lighting is displayed on the map.</span></span>
          <small className="legend-note">Streets without lighting or with unknown lighting conditions are shown in the route comparison chart. Point at &ldquo;Lighting&rdquo; there to see them on the map.</small>
        </section>

        <section className="side-sec">
          <h2 className="side-title">Potential crowds</h2>
          <label className="check legend-row">
            <input type="checkbox" checked={showBusy} onChange={() => setShowBusy(!showBusy)} />
            <span className="busy-swatch" aria-hidden /> <span>Pedestrian streets and public squares</span>
          </label>
          <label className="check legend-row">
            <input type="checkbox" checked={showBars} onChange={() => setShowBars(!showBars)} />
            <span className="bar-mark" aria-hidden>+</span> <span>Bars, pubs and cafés</span>
          </label>
          <small className="legend-note">These are places where people are likely to gather.</small>
        </section>

        <section className="side-sec">
          <h2 className="side-title">Parks and underpasses</h2>
          <span className="legend-row"><Swatch colour="var(--park)" /> <span>Route sections passing through parks</span></span>
          <span className="legend-row"><span className="arch" aria-hidden>∩</span> <span>Route sections passing through underpasses</span></span>
          <small className="legend-note">These features are shown in the route comparison chart. Point at &ldquo;Parks &amp; underpasses&rdquo; there to see them on the map.</small>
        </section>

        <section className="side-sec">
          <h2 className="side-title">Routes</h2>
          <span className="legend-row">{routes.map((_, i) => <RouteChip key={i} index={i} on={chosen === null || i === chosen} />)}</span>
          <small className="legend-note">{routes.length === 2 ? "Two" : "Three"} alternative routes from your starting point to your destination, presented in random order. You decide which route best suits your preferences.</small>
          <span className="legend-row"><span className="sel-swatch" aria-hidden /> Selected route. Click its row again to display {routes.length === 2 ? "both routes" : "all three routes"}.</span>
          <span className="legend-row"><span className="cursor-swatch" aria-hidden /> Point along the selected route.</span>
          <h3 className="side-sub">Travel time <HelpButton open={help === "time"} label="travel time" onClick={() => setHelp(help === "time" ? null : "time")} /></h3>
          {help === "time" && (
            <div className="info-pop">
              <p>A route that takes more than this many minutes longer than the fastest one is faded in the table, the chart and the map. Nothing is removed and no route is scored.</p>
            </div>
          )}
          <label className="slider compact-slider">
            <span>Fade routes that take more than</span>
            <b>{extra} min</b>
            <input type="range" min={0} max={30} value={extra} onChange={(e) => setExtra(Number(e.target.value))} aria-label="Minutes longer than the fastest route" />
          </label>
          <small className="legend-note">longer than the fastest route.</small>
        </section>

        <Sources compact />
      </aside>

      {/* ── the thinking area ───────────────────────────────────────────── */}
      <div className="compare-main">
        <section className="card trip-bar" aria-label="Trip">
          <PlaceField label="Start" value={from} presets={presets} onPick={(end) => { setFrom(end); reset(); }} />
          <PlaceField label="Destination" value={to} presets={presets} onPick={(end) => { setTo(end); reset(); }} />
          <div className="trip-field">
            <label htmlFor="mode">Travel mode</label>
            <div className="trip-input">
              <mode.Icon size={16} aria-hidden />
              <select id="mode" value={profile} onChange={(e) => { setProfile(e.target.value as Profile); reset(); }}>
                {MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              <ChevronDown size={16} aria-hidden className="chev" />
            </div>
          </div>
          <div className="trip-field">
            <label htmlFor="departure">Departure{sky && <span className="trip-hint"> · {LIGHT_WORD[sky]}</span>}</label>
            <div className="trip-input">
              <Clock size={16} aria-hidden />
              <select id="departure" value={departure} onChange={(e) => setDeparture(e.target.value)}>
                {HOURS.map((hour) => <option key={hour}>{hour}</option>)}
              </select>
              <ChevronDown size={16} aria-hidden className="chev" />
            </div>
          </div>
          <div className="trip-field">
            <label htmlFor="date">Date</label>
            <div className="trip-input">
              <CalendarDays size={16} aria-hidden />
              <input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value || date)} />
            </div>
          </div>
        </section>

        <div
          className="compare-grid"
          style={{
            "--map-w": `${(mapSize.size.width * 100).toFixed(2)}%`,
            ...(mapSize.size.height !== null ? { "--map-h": `${mapSize.size.height}px` } : {}),
          } as React.CSSProperties}
          data-sized={mapSize.size.height !== null ? "" : undefined}
        >
          <div className="compare-top" ref={topRef}>
          {/* ── map ───────────────────────────────────────────────────── */}
          <section className="card map-card compare-map" ref={mapRef}>
            <div className="map-wrap">
              <CompareMap
                tone={ev.tone}
                centre={city.centre}
                from={from}
                to={to}
                routes={routes}
                hidden={hidden}
                selected={chosen}
                highlight={highlight}
                litWays={layers.litWays}
                places={nearPlaces}
                reports={nearReports}
                busy={showBusy ? nearBusy : []}
                bars={showBars ? nearBars : []}
                order={ev.order}
                onTiles={setTilesOk}
                placing={placing}
                onPlace={place}
                lightArea={lightArea}
                cursor={cursor}
                onPickReport={setPicked}
                focus={focus}
                buffer={sliding ? radius : null}
              />
              <div className="map-place" role="group" aria-label="Set an end on the map">
                <MapPin size={13} aria-hidden />
                {([["A", "Start"], ["B", "Destination"]] as const).map(([letter, word]) => (
                  <button key={letter} type="button" aria-pressed={placing === letter} onClick={() => setPlacing(placing === letter ? null : letter)}>
                    {placing === letter ? `Tap the map for ${word.toLowerCase()}…` : `Set ${word.toLowerCase()} on map`}
                  </button>
                ))}
              </div>
              <span className="north" aria-hidden>N<br />▲</span>
              {!tilesOk && <p className="map-banner">The basemap did not load — the routes are still drawn.</p>}
              {routing && <p className="map-banner">Asking for routes…</p>}
              {routeError && <p className="map-banner warn">{routeError}</p>}
              {recordingError && <p className="map-banner warn">{recordingError}</p>}
              {mapSize.changed && (
                <button type="button" className="map-reset" onClick={mapSize.reset}>Reset map size</button>
              )}
            </div>
          </section>

          <MapHandle axis="x" size={mapSize.size} onChange={mapSize.update} onReset={mapSize.reset} rowRef={topRef} mapRef={mapRef} />

          {/* ── the routes in numbers — the control ─────────────────────── */}
          <section className="card factors">
            <div className="card-head">
              <h2>The routes in numbers</h2>
              <span className="card-hint">Click a route to focus on it; click again for {routes.length === 2 ? "both" : "all three"}.</span>
            </div>
            {routes.length === 0 ? (
              <p className="empty">{routing ? "Asking for routes…" : "No routes yet — pick a start and a destination above."}</p>
            ) : (
              <FactorBars
                columns={columns}
                routes={routes.length}
                inks={inks}
                muted={hidden}
                selected={chosen}
                onPick={(i) => toggleRoute(i)}
                chip={(i) => <RouteChip index={i} on={chosen === null || i === chosen} note={hidden[i] ? "over the time budget" : undefined} />}
              />
            )}
            {hidden.some(Boolean) && <p className="note">Faded: over the extra time you set (side panel).</p>}
            {reading && <p className="note">Reading what OpenStreetMap records along each route…</p>}
            {live.error && !scenarioLeg && <p className="note warn">{live.error}</p>}
            {handoff && (
              <a className="handoff" href={handoff.url} target="_blank" rel="noreferrer">
                <ExternalLink size={13} /> {mode.label} <RouteChip index={chosen ?? 0} /> in Google Maps ({handoff.waypoints} waypoints)
              </a>
            )}
          </section>
          </div>

          <MapHandle axis="y" size={mapSize.size} onChange={mapSize.update} onReset={mapSize.reset} rowRef={topRef} mapRef={mapRef} />

          <div className="compare-below">
          {/* ── timeline ──────────────────────────────────────────────── */}
          <section className="card timeline-card">
            <div className="card-head">
              <h2>Compare the routes along the way</h2>
              <span className="card-hint">{chosen === null ? "From start to destination. Click a route to select it." : "Click and drag across the selected route in the chart to explore a specific part of your journey."}</span>
            </div>
            {routes.length > 0 && (
              <Timeline
                evidence={evidence}
                inks={inks}
                hidden={hidden}
                selected={chosen}
                onSelect={(i) => toggleRoute(i)}
                brush={brush}
                onBrush={setBrush}
                rankOf={(report) => rankOf(report, ev.order)}
                cursor={cursor}
                onCursor={setCursor}
                reportsHidden={reportsOff}
                onTrack={setTrack}
              />
            )}
          </section>

          {/* ── what people said along the chosen route ─────────────────── */}
          <section className="card interval">
            {/* Evanthia, 17 Dec 2026: a dot tapped on the map shows its story HERE too. */}
            {picked && (
              <div className="picked">
                <h2>
                  The experience you clicked
                  <button type="button" className="link close" onClick={() => setPicked(null)} aria-label="Close the experience you clicked"><X size={14} aria-hidden /></button>
                </h2>
                <ReportCard report={picked} />
              </div>
            )}
            {chosen === null || !summary ? (
              <>
                <h2>What people said</h2>
                <p className="note">Click a route in the table to centre the map on it and read the stories people left along it, or click a dot on the map to read that one.</p>
              </>
            ) : (
              <>
                <h2 className="interval-title">
                  <RouteChip index={chosen} /> {brush ? `${Math.round(Math.min(...brush) * 100)}–${Math.round(Math.max(...brush) * 100)}% of the way` : "the whole route"}
                  {brush && <button type="button" className="link" onClick={() => setBrush(null)}>whole route</button>}
                </h2>
                <dl className="interval-facts">
                  <dt>Lighting</dt><dd>{summary.lighting}</dd>
                  <dt>♥ Places</dt><dd>{summary.places === 0 ? "none nearby" : `${summary.places} · ${summary.openingHours}`}</dd>
                  <dt>Reported safety experiences</dt><dd>{reportsOff ? <span className="struck-note">hidden — no kind ticked</span> : summary.reports}</dd>
                  <dt>Crowd</dt><dd>{summary.crowd}</dd>
                </dl>
                <h3>What people said here</h3>
                {reportsOff ? (
                  <p className="note">No kind of reported experience is ticked, so their stories are hidden too.</p>
                ) : summary.stories.length > 0 ? (
                  <ul className="stories">
                    {summary.stories.map((story) => (
                      <li key={story.id}>
                        <p className="narrative-label">{SOURCE_LABEL[story.source]}{story.place ? `, ${story.place}` : ""}:</p>
                        <Story text={story.note ?? ""} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="note">No one left a story about {brush ? "this stretch" : "this route"} among the kinds you ticked.</p>
                )}
              </>
            )}
          </section>
          </div>
        </div>
      </div>
    </main>
  );
}

/** A small ⓘ beside a setting: what it does, opened on demand (Angelos, 17 Dec 2026). */
function HelpButton({ open, label, onClick }: { open: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" className="info help-btn" aria-expanded={open} aria-label={`What ${label} means`} onClick={onClick}>
      <Info size={13} aria-hidden />
    </button>
  );
}
