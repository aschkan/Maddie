/**
 * How DIRECT a report is — the shading of the dots, and which kinds the
 * reader chooses to see. Nothing else.
 *
 * The words on screen are Evanthia's own sentence from her email of 11 Dec
 * 2026 ("Darker shades indicate more direct experiences, not greater severity
 * or risk"), with what "direct" means spelled out: "Darker shades show more
 * direct experiences: harassment is mentioned, or it happened to the person.
 * They do not show greater severity or risk." A one-day detour (17 Dec) to
 * "more intense reports" was reverted the same day: it replaced her latest
 * written wording and moved towards the very reading it was meant to avoid.
 * Angelos (13 Dec), asked what each mark means without the legend, read dark
 * as more severe — that is kept as an evaluation question (ask participants
 * before they see the legend), not answered by rewording.
 *
 * Meeting of 4 Dec 2026 (Evanthia): "more serious" implied the app knows what
 * the reader counts as serious ("a catcall shouldn't be labelled not
 * serious"), and the drag-to-reorder list was "complex … confusing". Now the
 * order is FIXED (the classes below, most direct account first), the shade
 * says only that, and every class has a show / don't show checkbox
 * (`DEFAULT_SHOWN` is the designer's starting view). Size no longer encodes
 * anything — every dot is the same size, the shade alone carries the class.
 *
 * The history below is kept for why the classes exist.
 *
 * From the supervisor meeting of 4 November 2026: "not all reports are the
 * same … I feel weird here versus I was harassed here." The map used to draw
 * every report in one full-strength colour, so a vague unease and a harassment
 * report looked identical and the dots drowned the parks and the bridges. Now:
 *
 *   * each report gets a RANK from an ordered list of kinds — the designer's
 *     default first, shown on screen, and the reader can drag to reorder it;
 *   * the rank becomes colour intensity + opacity + size (`palette.ts`
 *     `REPORT_RAMP`): darkest/most opaque = what the reader says matters most,
 *     the lightest is little more than an outline;
 *   * every report falls into exactly ONE class (`classOf`): harassment
 *     mentioned or not, crossed with whether it happened to the respondent or
 *     to others, plus "nothing happened, it feels threatening";
 *   * a very basic keyword read of the story text flags harassment and
 *     catcalling, so such a report can surface without anybody tagging it.
 *     "The point is not whether this is accurate. The point is how you show
 *     it." It is a hint about how to shade a dot, not a classifier, and it is
 *     labelled as such wherever it is shown.
 *
 * It never enters any score or count. Shading changes what stands out on the
 * map; it does not change what is counted.
 */

import type { Report, ReportType } from "./reports.ts";

/**
 * The CLASSES a report falls into — exactly one each. From the meeting of
 * 25 Nov 2026: "if a story is harassment and it happened to me, where does it
 * go, up or down?" The earlier list mixed two questions (what the story says,
 * and who it happened to), so one report could match several rows and the
 * reader could not tell which shade it would get. Now the two questions are
 * crossed:
 *
 *   is harassment or catcalling mentioned?  ×  did it happen to me or others?
 *
 * plus one class for a place where nothing is said to have happened. Every
 * report lands in exactly one row of the legend.
 */
export type ImportanceKey = "harassment-me" | "harassment-others" | "me" | "others" | "feeling";

export const IMPORTANCE_ITEMS: { id: ImportanceKey; label: string; hint: string }[] = [
  {
    id: "harassment-me",
    label: "Personally experienced harassment or catcalling",
    hint: "The story mentions harassment or catcalling (a basic keyword check, Dutch and English) and the respondent says it happened to them.",
  },
  {
    id: "harassment-others",
    label: "Harassment or catcalling experienced by someone else",
    hint: "The story mentions harassment or catcalling, and it happened to someone else (or the respondent does not say to whom).",
  },
  { id: "me", label: "Other personally experienced incidents", hint: "Something happened to the respondent here; the story does not mention harassment or catcalling." },
  { id: "others", label: "Other incidents experienced by someone else", hint: "Something happened to someone the respondent knows of; no mention of harassment or catcalling." },
  { id: "feeling", label: "Feelings of insecurity without a specific incident", hint: "The surroundings feel threatening, or no reason was given. Nothing is said to have happened." },
];

/** The fixed order of the shades: the most direct account first. */
export const DEFAULT_ORDER: ImportanceKey[] = IMPORTANCE_ITEMS.map((item) => item.id);

/** How many shades there are — one per rank. */
export const LEVELS = DEFAULT_ORDER.length;

/**
 * The view a reader starts with: the three darkest shades — harassment or
 * catcalling mentioned, or something happened to the person reporting.
 * Evanthia suggested "only the first and the second"; with Utrecht's routes
 * that left most stretches empty, so the third (a first-hand account) is on
 * too. "You pre-select the optimal view … then people can
 * change what they see." Every other class is one tick away, and the counts
 * say how many are not shown, so an unticked class never reads as "nobody
 * reported anything".
 */
export const DEFAULT_SHOWN: ImportanceKey[] = ["harassment-me", "harassment-others", "me"];

/** A stored set of shown classes, repaired: known keys only, in the fixed order. */
export function normaliseShown(raw: unknown): ImportanceKey[] {
  if (!Array.isArray(raw)) return [...DEFAULT_SHOWN];
  return DEFAULT_ORDER.filter((key) => raw.includes(key));
}

/**
 * Words that say harassment or catcalling happened, in the languages the
 * stories are written in. Stems, matched case-insensitively at a word start,
 * so "nageroepen", "nagefloten" and "lastiggevallen" all hit.
 */
const WORDS = [
  // Dutch
  "nageroepen", "naroepen", "nagefloten", "nafluiten", "gefloten", "sissen",
  "lastiggevallen", "lastig gevallen", "lastigvallen", "intimid", "betast", "aangerand", "aanranding",
  "achtervolg", "gevolgd", "seksue", "potloodvent", "begluurd", "opgewacht",
  "straatintimidatie", "uitgescholden",
  // English
  "harass", "catcall", "cat-call", "cat call", "whistl", "groped", "grope", "followed me", "stalk", "flashed",
  "assault", "sexual", "leered", "shouted at",
];

const PATTERN = new RegExp(`(^|[^\\p{L}])(${WORDS.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "iu");
// "straatintimidatie" contains "intimid" mid-word, so it is listed on its own.

/** Does the story text say harassment or catcalling happened? Basic and labelled as such. */
export function mentionsHarassment(note: string | undefined | null): boolean {
  return !!note && PATTERN.test(note);
}

/**
 * The ONE class a report belongs to. "Happened to me" beats "to others" when a
 * record gives both — the more direct account.
 */
export function classOf(report: Pick<Report, "category" | "reasons" | "note">): ImportanceKey {
  const reasons: ReportType[] = report.reasons?.length ? report.reasons : [report.category];
  const me = reasons.includes("experienced");
  const others = reasons.includes("witnessed");
  if (mentionsHarassment(report.note)) return me ? "harassment-me" : "harassment-others";
  if (me) return "me";
  if (others) return "others";
  return "feeling";
}

/** 0 = the darkest shade: where the report's class sits in the reader's order. */
export function rankOf(report: Pick<Report, "category" | "reasons" | "note">, order: readonly ImportanceKey[] = DEFAULT_ORDER): number {
  const at = order.indexOf(classOf(report));
  return at >= 0 ? at : LEVELS - 1;
}

/** An order read back from storage: every key once, unknown ones dropped, missing ones appended. */
export function normaliseOrder(raw: unknown): ImportanceKey[] {
  const out: ImportanceKey[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (DEFAULT_ORDER.includes(item as ImportanceKey) && !out.includes(item as ImportanceKey)) out.push(item as ImportanceKey);
    }
  }
  for (const key of DEFAULT_ORDER) if (!out.includes(key)) out.push(key);
  return out;
}

/** Move one key to another position — what a drop, or an up/down button, does. */
export function moveKey(order: readonly ImportanceKey[], key: ImportanceKey, to: number): ImportanceKey[] {
  const rest = order.filter((k) => k !== key);
  const at = Math.max(0, Math.min(rest.length, to));
  return [...rest.slice(0, at), key, ...rest.slice(at)];
}
