"use client";

/**
 * The line across the top of every board — title, where the data comes from,
 * the board's one-line instruction, the way to the others — and `Sources`,
 * the line under every board that credits the data.
 *
 * The credit is not decoration: Pointer's data may only be shown with its
 * source cited ("Onveilige Plekken kaart 2026, Pointer (KRO-NCRV) i.s.m. het
 * AD en de regionale titels"), so every board that draws it prints it.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Moon, Sun } from "lucide-react";

import { useEvidence } from "@/components/EvidenceProvider";
import { POINTER_CREDIT } from "@/lib/pointer";

/**
 * Two audiences, kept apart (supervisor meeting, 4 Nov 2026): the woman
 * deciding where to go gets the first two; the analysts' dashboard sits
 * behind its own door, labelled by who it is for.
 */
const BOARDS = [
  { href: "/", label: "Plan a route" },
  { href: "/explore", label: "Around me" },
];
const ANALYST = { href: "/dashboard", label: "Data dashboard", who: "for researchers & city" };

const DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function BoardHeader({ title, note }: { title: string; note: React.ReactNode }) {
  const { tone, toggleTheme } = useEvidence();
  const path = usePathname();
  return (
    <header className="board-head">
      <div className="board-title">
        <h1>Maddie: {title}</h1>
        <p className="board-sub">See what is known about the streets between your start and your destination — and decide for yourself.</p>
      </div>
      <p className="board-note">{note}</p>
      <nav className="board-nav" aria-label="Boards">
        {BOARDS.map((board) => (
          <Link
            key={board.href}
            href={board.href}
            className={path === board.href ? "on" : undefined}
            aria-current={path === board.href ? "page" : undefined}
          >
            {board.label}
          </Link>
        ))}
        <Link
          href={ANALYST.href}
          className={`analyst${path === ANALYST.href ? " on" : ""}`}
          aria-current={path === ANALYST.href ? "page" : undefined}
        >
          {ANALYST.label} <small>{ANALYST.who}</small>
        </Link>
        <button type="button" className="theme" onClick={toggleTheme} aria-label="Switch light or dark">
          {tone === "night" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </nav>
    </header>
  );
}

/** The credit line every board ends with. */
export function Sources({ compact = false }: { compact?: boolean }) {
  const { datasets, backend, reportError, reports, reportsLoading, city } = useEvidence();
  const pointer = datasets.find((set) => set.id === "pointer");
  const count = reportsLoading ? "loading…" : `${reports.length.toLocaleString("en-GB")} within 9 km of ${city.name}`;
  if (compact) {
    // The side panel's version: the credit Pointer requires, in one short block.
    return (
      <footer className="sources compact">
        <p><b>Reported safety experiences:</b> {count}{reportError && <span className="warn"> — {reportError}</span>}</p>
        <p>
          <b>Source:</b> {POINTER_CREDIT}
          {pointer?.exportedAt && <> (export of {DATE.format(new Date(pointer.exportedAt))})</>}. Not for commercial use.
        </p>
        <p><b>Streets, lighting and places:</b> © OpenStreetMap contributors.</p>
      </footer>
    );
  }
  return (
    <footer className="sources">
      <p>
        <b>Reported safety experiences:</b>{" "}
        {count}
        {backend === "browser" && " — no database on this server, so only what was shared in this browser"}
        {reportError && <span className="warn"> — {reportError}</span>}
      </p>
      <p>
        <b>Source:</b> {POINTER_CREDIT}
        {pointer?.exportedAt && <> (export of {DATE.format(new Date(pointer.exportedAt))})</>}. A reported safety experience is
        a place a respondent pinned on Pointer&apos;s national map &ldquo;Onveilige plekken&rdquo;, with the reason they
        gave — something happened to them, to someone they know, or the place feels threatening. Not police records,
        and not a measure of risk. Not for commercial use.
      </p>
      <p><b>Streets, lighting and places:</b> © OpenStreetMap contributors.</p>
    </footer>
  );
}
