/**
 * "Tell us what we are missing" — a reader's suggestion for the list of places
 * some people find safe, and the checklist she ticked when she sent it.
 *
 * Meeting of 4 Dec 2026 (Evanthia): "make it as simple as possible … a simple
 * checklist of what is included now … and an extra point, add libraries, but
 * without you needing automatically to do it." So a suggestion is COLLECTED,
 * never acted on: nothing reads this collection to change what the map draws.
 * The study team reads it in `/admin` ("we're going to learn a lot from women
 * … what they don't consider safe").
 *
 * Pure, tested. The route (`/api/suggestions`) only stores what `parseSuggestion`
 * returns; the public POST can write nothing else.
 */

export interface Suggestion {
  /** What the reader typed, trimmed. */
  text: string;
  /** The place kinds she had ticked at that moment (`PLACE_KINDS` ids). */
  ticked: string[];
  /** The kinds she had UNticked — the interesting half for the study. */
  unticked: string[];
  /** The city the board was showing. */
  city: string;
  /** ISO time the server received it. */
  at: string;
}

/** A suggestion is a word or a sentence, not an essay. */
export const SUGGESTION_MAX = 300;

/**
 * Validate a POST body against the known place kinds. Returns null for
 * anything that is not a usable suggestion — empty text, wrong types — and
 * drops kind ids the app does not know rather than storing them.
 */
export function parseSuggestion(body: unknown, knownKinds: readonly string[], now: Date): Suggestion | null {
  if (!body || typeof body !== "object") return null;
  const raw = body as Record<string, unknown>;
  const text = typeof raw.text === "string" ? raw.text.replace(/\s+/g, " ").trim().slice(0, SUGGESTION_MAX) : "";
  const kinds = (value: unknown) =>
    Array.isArray(value) ? knownKinds.filter((kind) => value.includes(kind)) : [];
  const ticked = kinds(raw.ticked);
  const unticked = knownKinds.filter((kind) => !ticked.includes(kind));
  // An empty box with a changed checklist is still worth keeping: it says what
  // she does NOT count. An empty box with the default checklist says nothing.
  if (!text && unticked.length === 0) return null;
  const city = typeof raw.city === "string" ? raw.city.slice(0, 40) : "";
  return { text, ticked, unticked, city, at: now.toISOString() };
}
