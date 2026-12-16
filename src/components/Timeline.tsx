"use client";

/**
 * "Compare the routes along the way" — every route on one 0–100% progress
 * axis, five tracks each, in the SAME order and with the SAME names as the
 * bars above (`FACTOR_GROUPS` in `CompareBoard.tsx`): lighting, places to go
 * in, reported places, crowd, parks & underpasses. Meeting of 25 Nov 2026: "if
 * there is no reason for the inconsistency, remain consistent."
 *
 * Coordinated with the map: hovering or tapping the selected route's tracks
 * moves a cursor here AND on the map; tapping a route on the map moves it
 * here. Kept as it was — "the one that helps me the most … everyone
 * loved it" — with parks now GREEN, report dots shaded by how intense the
 * report is, and a crowd track (busy streets as +, bars as small squares).
 *
 * Progress, not metres, so the three line up; the board's footnote says the
 * distances differ. Drag across the SELECTED route's tracks to brush an
 * interval — the map highlights it and the panel beside describes it. Click
 * another route to select it.
 *
 * Meeting of 4 Dec 2026: the selected route gets the SAME thick black outline
 * as its row in the table ("coordinated views"); with nothing selected every
 * route is at full strength. The count of safety reports along each route is
 * printed in brackets beside the track name — "it's really difficult for me to
 * assess the amount from the dots alone". Tracks are shorter, so the whole
 * comparison fits on a laptop screen under the map.
 */

import { useRef } from "react";

import { useSvgId, useWidth, Hatch } from "@/components/charts";
import { RouteChipSvg } from "@/components/RouteChip";
import { SOURCE_LABEL, type Report } from "@/lib/reports";
import { REPORT_OPACITY, REPORT_RADIUS } from "@/lib/palette";
import { type RouteEvidence } from "@/lib/evidence";

/** Same names, same order as the bars' group headers. */
export const TRACKS = ["Lighting", "♥ Places", "Reported experiences", "Crowd", "Parks & underpasses"] as const;

interface Props {
  evidence: (RouteEvidence | null)[];
  inks: string[];
  hidden: boolean[];
  /** The route chosen in the table, or null for none. */
  selected: number | null;
  onSelect: (index: number | null) => void;
  brush: [number, number] | null;
  onBrush: (range: [number, number] | null) => void;
  /** A report's shade, 0 = the most direct account. */
  rankOf?: (report: Report) => number;
  /** The point being looked at on the selected route (0–1), shared with the map. */
  cursor: number | null;
  onCursor: (at: number | null) => void;
  /** Reports switched off by the reader: say so, never draw an empty track. */
  reportsHidden?: boolean;
  /**
   * The track the pointer is on (0–4, any route), or null — the board draws
   * the stretches of "Lighting" and "Parks & underpasses" on the map while it
   * stays there (Angelos, 17 Dec 2026).
   */
  onTrack?: (track: number | null) => void;
}

const HEART = "M12 21s-6.7-4.35-9.33-8.1C.6 9.95 2.02 5.5 6.04 5.5c2.3 0 3.6 1.4 4.46 2.66.86-1.26 2.16-2.66 4.46-2.66 4.02 0 5.44 4.45 3.37 7.4C18.7 16.65 12 21 12 21z";

export default function Timeline({ evidence, inks, hidden, selected, onSelect, brush, onBrush, rankOf, cursor, onCursor, reportsHidden = false, onTrack }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>(700);
  const hatch = useSvgId("tl-hatch");
  const narrow = width < 560;
  const nameW = narrow ? 70 : 74;
  // Wide enough for "Reported experiences (123)" — at 136 the count ran into the plot (Evanthia, 17 Dec 2026).
  const trackW = narrow ? 104 : 166;
  const right = 12;
  const top = 22;
  const trackH = narrow ? 18 : 15;
  const gap = 5;
  const blockH = TRACKS.length * trackH + gap * 2;
  const plotX = nameW + trackW;
  const plotW = Math.max(80, width - plotX - right);
  const x = (fraction: number) => plotX + fraction * plotW;
  const height = top + evidence.length * blockH + 22;
  const drag = useRef<number | null>(null);
  const track = useRef<number | null>(null);
  const pointTrack = (next: number | null) => {
    if (track.current === next) return;
    track.current = next;
    onTrack?.(next);
  };
  const trackAt = (clientY: number, svg: SVGSVGElement) => {
    const box = svg.getBoundingClientRect();
    const inBlock = clientY - box.top - top - blockAt(clientY, svg) * blockH - gap;
    const t = Math.floor(inBlock / trackH);
    return t >= 0 && t < TRACKS.length ? t : null;
  };

  const fractionAt = (clientX: number, svg: SVGSVGElement) => {
    const box = svg.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - box.left - plotX) / plotW));
  };
  const blockAt = (clientY: number, svg: SVGSVGElement) => {
    const box = svg.getBoundingClientRect();
    return Math.floor((clientY - box.top - top) / blockH);
  };

  return (
    <div ref={ref} className="chart timeline">
      <svg
        width={width}
        height={height}
        className="brushable"
        onPointerDown={(event) => {
          const svg = event.currentTarget;
          const block = blockAt(event.clientY, svg);
          if (block < 0 || block >= evidence.length) return;
          if (block !== selected) {
            onSelect(block);
            return;
          }
          // Tapping the selected route's name again lets go of it.
          if (event.clientX - svg.getBoundingClientRect().left < nameW) {
            onSelect(null);
            return;
          }
          const box = svg.getBoundingClientRect();
          if (event.clientX - box.left < plotX) return;
          const at = fractionAt(event.clientX, svg);
          drag.current = at;
          svg.setPointerCapture(event.pointerId);
          onBrush([at, at]);
        }}
        onPointerMove={(event) => {
          const svg = event.currentTarget;
          const block = blockAt(event.clientY, svg);
          pointTrack(block >= 0 && block < evidence.length ? trackAt(event.clientY, svg) : null);
          if (drag.current === null) {
            // Hover along the selected route: the map's cursor follows.
            const box = svg.getBoundingClientRect();
            if (blockAt(event.clientY, svg) === selected && event.clientX - box.left >= plotX) onCursor(fractionAt(event.clientX, svg));
            return;
          }
          onBrush([drag.current, fractionAt(event.clientX, svg)]);
        }}
        onPointerUp={() => {
          // A tap, not a drag: mark that one point, here and on the map.
          if (drag.current !== null && brush && Math.abs(brush[1] - brush[0]) < 0.01) {
            onBrush(null);
            onCursor(drag.current);
          }
          drag.current = null;
        }}
        onPointerLeave={() => pointTrack(null)}
        role="img"
        aria-label="Factors along each route, by progress"
      >
        <defs><Hatch id={hatch} /></defs>

        {[0, 25, 50, 75, 100].map((tick) => (
          <g key={tick}>
            <text x={x(tick / 100)} y={11} textAnchor="middle" className="tick">{tick === 0 ? "start" : tick === 100 ? "destination" : `${tick}%`}</text>
            <line x1={x(tick / 100)} x2={x(tick / 100)} y1={15} y2={top + evidence.length * blockH} className={tick === 0 || tick === 100 ? "axis" : "grid dashed"} />
          </g>
        ))}

        {evidence.map((ev, i) => {
          const y0 = top + i * blockH;
          const on = i === selected;
          const faded = selected !== null && !on;
          const ink = inks[i] ?? "var(--ink)";
          const yTrack = (t: number) => y0 + gap + t * trackH;
          return (
            <g key={i} opacity={hidden[i] ? 0.35 : faded ? 0.45 : 1}>
              <line x1={0} x2={width} y1={y0 + blockH} y2={y0 + blockH} className="grid" />
              <RouteChipSvg index={i} on={on} x={2} y={y0 + gap} />
              {ev && <text x={4} y={y0 + gap + 34} className="tick">{Math.round(ev.minutes)} min</text>}
              <line x1={nameW - 6} x2={nameW - 6} y1={y0 + gap} y2={y0 + blockH - gap} style={{ stroke: ink }} strokeWidth={2} />
              {TRACKS.map((track, t) => (
                <text
                  key={track}
                  x={nameW + 2}
                  y={yTrack(t) + trackH / 2 + 4}
                  className={`track-label${t === 2 && reportsHidden ? " struck" : ""}`}
                >
                  {narrow && t === 4 ? "Parks & ∩" : narrow && t === 2 ? "Reports" : track}
                  {t === 2 && ev && !reportsHidden && <tspan className="track-count"> ({ev.reports.length})</tspan>}
                </text>
              ))}

              {!ev ? (
                <text x={plotX + 8} y={yTrack(1) + 6} className="tick">Reading what OpenStreetMap records along this route…</text>
              ) : (
                <>
                  {/* lighting: lit / unlit / unknown, end to end */}
                  {ev.lighting.map((run, r) => (
                    <rect
                      key={r}
                      x={x(run.from)}
                      y={yTrack(0) + 3}
                      width={Math.max(0.5, x(run.to) - x(run.from))}
                      height={trackH - 6}
                      style={{ fill: run.value === "yes" ? "var(--lit)" : run.value === "no" ? "var(--unlit)" : `url(#${hatch})` }}
                    />
                  ))}
                  {ev.lighting.length === 0 && (
                    <rect x={x(0)} y={yTrack(0) + 3} width={plotW} height={trackH - 6} style={{ fill: `url(#${hatch})` }} />
                  )}
                  {/* places */}
                  <line x1={x(0)} x2={x(1)} y1={yTrack(1) + trackH / 2} y2={yTrack(1) + trackH / 2} className="track" />
                  {ev.places.map((mark, m) => (
                    <path key={m} d={HEART} transform={`translate(${x(mark.at) - 5.5} ${yTrack(1) + 1.5}) scale(0.46)`} style={{ fill: "var(--place)" }}>
                      <title>{mark.item.name ?? mark.item.label}</title>
                    </path>
                  ))}
                  {/* reports — or, switched off, a sentence saying so (never an empty track) */}
                  {reportsHidden ? (
                    <text x={plotX + 4} y={yTrack(2) + trackH / 2 + 4} className="tick hidden-note">Hidden — no kind of reported experience is ticked</text>
                  ) : (
                    <line x1={x(0)} x2={x(1)} y1={yTrack(2) + trackH / 2} y2={yTrack(2) + trackH / 2} className="track" />
                  )}
                  {!reportsHidden && [...ev.reports]
                    .map((mark) => ({ mark, rank: rankOf ? rankOf(mark.item) : 0 }))
                    .sort((a, b) => b.rank - a.rank)
                    .map(({ mark, rank }, m) => {
                      const r = Math.min(rank, REPORT_RADIUS.length - 1);
                      return (
                        <circle
                          key={m}
                          cx={x(mark.at)}
                          cy={yTrack(2) + trackH / 2}
                          r={Math.min(4.5, REPORT_RADIUS[r]! * 0.85)}
                          style={{ fill: `var(--rank-${r})`, stroke: r === REPORT_RADIUS.length - 1 ? "var(--rank-2)" : "var(--card)" }}
                          fillOpacity={REPORT_OPACITY[r]}
                          strokeWidth={0.8}
                        >
                          <title>{SOURCE_LABEL[mark.item.source]}{mark.item.place ? ` · ${mark.item.place}` : ""}{mark.item.note ? ` — "${mark.item.note.slice(0, 120)}${mark.item.note.length > 120 ? "…" : ""}"` : ""}</title>
                        </circle>
                      );
                    })}
                  {/* crowd: busy streets as faint shading behind the line (an area), bars as small crosses */}
                  {ev.busy.map((mark, m) => (
                    <rect key={`b${m}`} x={x(Math.max(0, mark.at - 0.025))} y={yTrack(3) + 1} width={Math.max(3, x(Math.min(1, mark.at + 0.025)) - x(Math.max(0, mark.at - 0.025)))} height={trackH - 2} style={{ fill: "var(--crowd)" }} fillOpacity={0.3}>
                      <title>{mark.item.name ?? mark.item.label}</title>
                    </rect>
                  ))}
                  <line x1={x(0)} x2={x(1)} y1={yTrack(3) + trackH / 2} y2={yTrack(3) + trackH / 2} className="track" />
                  {ev.nightlife.map((mark, m) => (
                    <path key={`n${m}`} d={`M ${x(mark.at)} ${yTrack(3) + trackH / 2 - 4} v 8 M ${x(mark.at) - 4} ${yTrack(3) + trackH / 2} h 8`} style={{ stroke: "var(--nightlife)" }} strokeWidth={2} strokeLinecap="round">
                      <title>{mark.item.name ? `${mark.item.name} · ${mark.item.label}` : mark.item.label}</title>
                    </path>
                  ))}
                  {/* parks (green) and underpasses (∩) */}
                  <line x1={x(0)} x2={x(1)} y1={yTrack(4) + trackH / 2} y2={yTrack(4) + trackH / 2} className="track" />
                  {ev.parks.map((run, r) => (
                    <rect key={r} x={x(run.from)} y={yTrack(4) + 3} width={Math.max(2, x(run.to) - x(run.from))} height={trackH - 6} rx={2} style={{ fill: "var(--park)" }}>
                      <title>Through a park</title>
                    </rect>
                  ))}
                  {ev.underpasses.map((mark, m) => (
                    <path
                      key={m}
                      d={`M ${x(mark.at) - 5} ${yTrack(4) + trackH - 2} v -4 a 5 5 0 0 1 10 0 v 4`}
                      fill="none"
                      style={{ stroke: "var(--ink)" }}
                      strokeWidth={2}
                    >
                      <title>Underpass</title>
                    </path>
                  ))}
                </>
              )}

              {on && (
                <rect x={1} y={y0 + 2} width={width - 2} height={blockH - 4} rx={10} className="selected-outline" pointerEvents="none" />
              )}
              {on && cursor !== null && (
                <g pointerEvents="none">
                  <line x1={x(cursor)} x2={x(cursor)} y1={y0 + 2} y2={y0 + blockH - 2} className="cursor-line" />
                  <circle cx={x(cursor)} cy={y0 + 4} r={4} className="cursor-dot" />
                </g>
              )}
              {on && brush && (
                <g pointerEvents="none">
                  <rect x={x(Math.min(...brush))} y={y0 + 4} width={Math.max(1, x(Math.max(...brush)) - x(Math.min(...brush)))} height={blockH - 8} className="brush" />
                  <line x1={x(Math.min(...brush))} x2={x(Math.min(...brush))} y1={y0 + 2} y2={y0 + blockH - 2} className="brush-edge dashed" />
                  <line x1={x(Math.max(...brush))} x2={x(Math.max(...brush))} y1={y0 + 2} y2={y0 + blockH - 2} className="brush-edge dashed" />
                </g>
              )}
            </g>
          );
        })}

        <text x={plotX + plotW / 2} y={height - 6} textAnchor="middle" className="axis-title">Progress along each route</text>
      </svg>
    </div>
  );
}
