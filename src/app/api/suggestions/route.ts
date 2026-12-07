/**
 * "Tell us what we are missing" — suggestions for the places some people find
 * safe (`src/lib/suggestions.ts`).
 *
 * POST is public, writes only what `parseSuggestion` returns, and is capped so
 * it cannot fill the disk. GET is the study team's: 401 without the admin
 * session. With no `MONGO_URI` nothing is stored and the reply says so, so the
 * page can tell the reader honestly that her suggestion went nowhere.
 */

import { NextResponse } from "next/server";

import { isAdminRequest } from "@/lib/auth";
import { db } from "@/lib/db";
import { PLACE_KINDS } from "@/lib/layers";
import { parseSuggestion, type Suggestion } from "@/lib/suggestions";

export const dynamic = "force-dynamic";

const COLLECTION = "suggestions";
const MAX_STORED = 20_000;

function fail(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("Send JSON.", 400);
  }
  const suggestion = parseSuggestion(body, PLACE_KINDS, new Date());
  if (!suggestion) return fail("Nothing to send — type a place, or change the checklist.", 400);
  let database;
  try {
    database = await db();
  } catch {
    return fail("The database could not be reached; your suggestion was not saved.", 503);
  }
  if (!database) return NextResponse.json({ stored: false, backend: "browser" });
  const collection = database.collection<Suggestion>(COLLECTION);
  if ((await collection.estimatedDocumentCount()) >= MAX_STORED) return fail("The suggestion box is full.", 507);
  await collection.insertOne({ ...suggestion });
  return NextResponse.json({ stored: true, backend: "mongo" });
}

export async function GET(request: Request) {
  if (!isAdminRequest(request)) return fail("Sign in first.", 401);
  let database;
  try {
    database = await db();
  } catch {
    return fail("The database could not be reached.", 503);
  }
  if (!database) return NextResponse.json({ backend: "browser", suggestions: [] });
  const rows = await database.collection<Suggestion>(COLLECTION)
    .find({}, { projection: { _id: 0 } })
    .sort({ at: -1 })
    .limit(2_000)
    .toArray();
  return NextResponse.json({ backend: "mongo", suggestions: rows });
}
