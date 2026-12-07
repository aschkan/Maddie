import assert from "node:assert/strict";
import test from "node:test";

import { parseSuggestion, SUGGESTION_MAX } from "../src/lib/suggestions.ts";

const KINDS = ["police", "library", "transit"];
const NOW = new Date("2026-12-07T12:00:00Z");

test("a suggestion keeps the text and splits the checklist into ticked and unticked", () => {
  const s = parseSuggestion({ text: "  libraries \n please ", ticked: ["library", "transit", "nonsense"], city: "utrecht" }, KINDS, NOW);
  assert.deepEqual(s, { text: "libraries please", ticked: ["library", "transit"], unticked: ["police"], city: "utrecht", at: NOW.toISOString() });
});

test("an empty box with the default checklist says nothing and is not stored", () => {
  assert.equal(parseSuggestion({ text: "   ", ticked: KINDS }, KINDS, NOW), null);
  assert.equal(parseSuggestion(null, KINDS, NOW), null);
  assert.equal(parseSuggestion("libraries", KINDS, NOW), null);
});

test("an empty box with a changed checklist is kept — what she does not count is the point", () => {
  const s = parseSuggestion({ text: "", ticked: ["library"] }, KINDS, NOW);
  assert.deepEqual(s?.unticked, ["police", "transit"]);
});

test("the text is capped", () => {
  const s = parseSuggestion({ text: "x".repeat(5000), ticked: KINDS }, KINDS, NOW);
  assert.equal(s?.text.length, SUGGESTION_MAX);
});
