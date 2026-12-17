"use client";

/**
 * The reader's checklists — one pattern everywhere (meeting of 4 Dec 2026):
 * every kind of mark on the map has a box, show / don't show, next to its
 * swatch. The legend IS the control.
 *
 *   * `ReportKinds` — the five shades of a safety report. The drag-to-reorder
 *     list was "complex … confusing"; the order of the shades is fixed now and
 *     each one is simply shown or not. Counts beside each, so an unticked kind
 *     never reads as "nobody reported anything".
 *   * `PlaceChecklist` — "places some people find safe": which kinds count as
 *     a heart for this reader, plus "Tell us what we are missing". Collected,
 *     never acted on automatically (`src/lib/suggestions.ts`).
 *   * `ReportIcons` — the five shades in a row, no text, repeated next to the
 *     words "Safety reports" wherever they appear, so the two read as one thing.
 *   * `DataNote` — what the safety reports ARE, in Pointer's own words, with an
 *     ⓘ that opens the provenance.
 */

import { useState } from "react";
import { Info, Send } from "lucide-react";

import { useEvidence } from "@/components/EvidenceProvider";
import { IMPORTANCE_ITEMS, type ImportanceKey } from "@/lib/importance";
import { PLACE_KINDS, SAFE_SPOTS } from "@/lib/layers";
import { POINTER_CREDIT } from "@/lib/pointer";
import { REPORT_OPACITY } from "@/lib/palette";

/** Where Pointer publishes the map the data comes from. */
export const POINTER_URL = "https://pointer.kro-ncrv.nl/";

/** One dot as the map draws that shade — every shade the same size. */
export function RankDot({ rank, size = 12 }: { rank: number; size?: number }) {
  const last = REPORT_OPACITY.length - 1;
  const r = Math.min(rank, last);
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden className="rank-dot">
      <circle cx={7} cy={7} r={5} style={{ fill: `var(--rank-${r})`, stroke: r === last ? "var(--rank-2)" : "var(--card)" }} fillOpacity={REPORT_OPACITY[r]} strokeWidth={1} />
    </svg>
  );
}

/** The five shades, icons only — beside the words "Safety reports". */
export function ReportIcons() {
  return (
    <span className="rank-ramp" aria-hidden>
      {IMPORTANCE_ITEMS.map((_, r) => <RankDot key={r} rank={r} />)}
    </span>
  );
}

/** Show / don't show, per shade. `counts` is per class, for the current view. */
export function ReportKinds({ counts, disabled = false }: { counts?: Partial<Record<ImportanceKey, number>>; disabled?: boolean }) {
  const { shown, setShown } = useEvidence();
  const toggle = (key: ImportanceKey) =>
    setShown(shown.includes(key) ? shown.filter((k) => k !== key) : [...shown, key]);
  return (
    <ul className="checklist" aria-label="Which reported safety experiences to show">
      {IMPORTANCE_ITEMS.map((item, rank) => (
        <li key={item.id}>
          <label className="check" title={item.hint}>
            <input type="checkbox" checked={shown.includes(item.id)} disabled={disabled} onChange={() => toggle(item.id)} />
            <RankDot rank={rank} />
            <span>{item.label}{counts && counts[item.id] !== undefined && <small className="count"> ({counts[item.id]})</small>}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}

const SPOT = new Map(SAFE_SPOTS.map((kind) => [kind.id, kind]));

/** "Places some people find safe — change them if you disagree." */
export function PlaceChecklist() {
  const { placeKinds, setPlaceKinds, city } = useEvidence();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [sent, setSent] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const toggle = (kind: string) =>
    setPlaceKinds(placeKinds.includes(kind) ? placeKinds.filter((k) => k !== kind) : [...placeKinds, kind]);

  async function send() {
    setSending(true);
    setSent(null);
    try {
      const response = await fetch("/api/suggestions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text, ticked: placeKinds, city: city.id }),
      });
      const reply = (await response.json().catch(() => ({}))) as { stored?: boolean; error?: string };
      if (!response.ok) setSent(reply.error ?? "Could not send it — try again later.");
      else if (reply.stored) { setSent("Thank you — the study team will read it."); setText(""); }
      else setSent("This copy of the app has no database, so nothing was stored.");
    } catch {
      setSent("Could not send it — try again later.");
    } finally {
      setSending(false);
    }
  }

  const changed = placeKinds.length !== PLACE_KINDS.length;
  return (
    <div className="place-check">
      <button type="button" className="section-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {/* Evanthia (11 Dec 2026): "Customize safe place types"; "6 of 9 kinds shown" was confusing (12 Dec). "safe" is left out: the only place the word may appear is "places some people find safe". */}
        <span>Customize place types</span>
      </button>
      {open && (
        <div className="place-pop">
          <ul className="checklist cols" aria-label="Which places count">
            {PLACE_KINDS.map((kind) => (
              <li key={kind}>
                <label className="check" title={SPOT.get(kind)?.note}>
                  <input type="checkbox" checked={placeKinds.includes(kind)} onChange={() => toggle(kind)} />
                  <span>{SPOT.get(kind)?.label ?? kind}</span>
                </label>
              </li>
            ))}
          </ul>
          <label className="suggest">
            <span>Tell us what we are missing</span>
            <span className="suggest-row">
              <input type="text" value={text} maxLength={300} placeholder="e.g. libraries" onChange={(e) => setText(e.target.value)} />
              <button type="button" className="btn-mini" disabled={sending || (!text.trim() && !changed)} onClick={() => void send()}>
                <Send size={13} aria-hidden /> Send
              </button>
            </span>
          </label>
          {sent && <small className="legend-note">{sent}</small>}
        </div>
      )}
    </div>
  );
}

/** What the safety reports are, in the dataset's own words — and where they come from. */
export function DataNote() {
  const [open, setOpen] = useState(false);
  return (
    <div className="data-note">
      <p>
        These are places marked by women on Pointer&apos;s national map, <i>&ldquo;Onveilige plekken&rdquo;</i> (Unsafe Places), in
        response to the question <i>&ldquo;Where do you feel uneasy, and why?&rdquo;</i> Each contribution describes a personal
        experience, an incident involving someone else, or a perception of the place itself.{" "}
        <button type="button" className="info" aria-expanded={open} aria-label="Where the data comes from" onClick={() => setOpen(!open)}>
          <Info size={14} aria-hidden />
        </button>
      </p>
      {open && (
        <div className="info-pop">
          <p><b>Source:</b> {POINTER_CREDIT}. <a href={POINTER_URL} target="_blank" rel="noreferrer">Pointer (KRO-NCRV)</a>.</p>
          <p>A survey run with the AD and regional newspapers since March 2024 — &ldquo;on this map thousands of women reveal places&rdquo; where they do not feel at ease. One row is one pinned place with the answers about it.</p>
          <p>Not police records, and not incidents: most places are pinned because the surroundings feel threatening, not because something happened. The date is when the survey was filled in, not when anything happened. Not a measure of risk; not for commercial use.</p>
          <p>Streets, lighting, parks and places come from OpenStreetMap.</p>
        </div>
      )}
    </div>
  );
}
