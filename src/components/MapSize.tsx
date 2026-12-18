"use client";

/**
 * A resizable map on Plan a route (Evanthia, email of 18 Dec 2026: "It would
 * be nice if map can be resizable").
 *
 * Two handles, both outside the map so a drag can never pan it by accident
 * (the map is passive on purpose, 4 Dec 2026):
 *
 *   * the gap between the map and "The routes in numbers" — drag left/right
 *     to give the map more or less of the width;
 *   * the edge under that row — drag down for a taller map (the right-hand
 *     side scrolls; nothing is hidden), up for a shorter one.
 *
 * Arrow keys move a focused handle, a double click or "Reset map size" puts
 * the default back. The size is kept in this browser only.
 *
 * Desktop only: on a phone the map is already full width and the page
 * scrolls, so the handles are not drawn (CSS).
 */

import { useCallback, useEffect, useRef, useState } from "react";

/** Share of the width the map takes by default: 5 of 12 columns, as before. */
export const MAP_WIDTH_DEFAULT = 5 / 12;
const WIDTH_MIN = 0.28;
const WIDTH_MAX = 0.78;
const HEIGHT_MIN = 220;
const HEIGHT_MAX = 1400;
const KEY = "maddie.map-size";

export interface MapSize {
  /** Share of the row's width, 0..1. */
  width: number;
  /** Pixels, or null for "fill what is left" (the one-screen default). */
  height: number | null;
}

const DEFAULT: MapSize = { width: MAP_WIDTH_DEFAULT, height: null };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function useMapSize() {
  const [size, setSize] = useState<MapSize>(DEFAULT);
  // Read after mount: localStorage does not exist during the server render.
  useEffect(() => {
    void (async () => {
      try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<MapSize> | null;
        if (saved && typeof saved.width === "number") {
          setSize({
            width: clamp(saved.width, WIDTH_MIN, WIDTH_MAX),
            height: typeof saved.height === "number" ? clamp(saved.height, HEIGHT_MIN, HEIGHT_MAX) : null,
          });
        }
      } catch {
        /* a broken saved value is the default */
      }
    })();
  }, []);
  const update = useCallback((next: MapSize) => {
    setSize(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* private mode: the size just is not kept */
    }
  }, []);
  const reset = useCallback(() => {
    setSize(DEFAULT);
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* nothing kept, nothing to remove */
    }
  }, []);
  const changed = size.width !== DEFAULT.width || size.height !== DEFAULT.height;
  return { size, update, reset, changed };
}

/**
 * One drag handle. `axis` "x" changes the width share (measured against the
 * row it sits in), "y" the height in pixels (measured from the map's top).
 */
export function MapHandle({ axis, size, onChange, onReset, rowRef, mapRef }: {
  axis: "x" | "y";
  size: MapSize;
  onChange: (next: MapSize) => void;
  onReset: () => void;
  rowRef: React.RefObject<HTMLElement | null>;
  mapRef: React.RefObject<HTMLElement | null>;
}) {
  const dragging = useRef(false);

  const fromPointer = (event: React.PointerEvent) => {
    if (axis === "x") {
      const row = rowRef.current?.getBoundingClientRect();
      if (!row || row.width === 0) return;
      onChange({ ...size, width: clamp((event.clientX - row.left) / row.width, WIDTH_MIN, WIDTH_MAX) });
    } else {
      const map = mapRef.current?.getBoundingClientRect();
      if (!map) return;
      onChange({ ...size, height: Math.round(clamp(event.clientY - map.top, HEIGHT_MIN, HEIGHT_MAX)) });
    }
  };

  const onKey = (event: React.KeyboardEvent) => {
    const step = event.shiftKey ? 5 : 1;
    if (axis === "x" && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      const delta = (event.key === "ArrowRight" ? 0.02 : -0.02) * step;
      onChange({ ...size, width: clamp(size.width + delta, WIDTH_MIN, WIDTH_MAX) });
    } else if (axis === "y" && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      const current = size.height ?? mapRef.current?.getBoundingClientRect().height ?? 320;
      const delta = (event.key === "ArrowDown" ? 20 : -20) * step;
      onChange({ ...size, height: Math.round(clamp(current + delta, HEIGHT_MIN, HEIGHT_MAX)) });
    } else if (event.key === "Home") {
      event.preventDefault();
      onReset();
    }
  };

  return (
    <div
      className={`map-handle map-handle-${axis}`}
      role="separator"
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-label={axis === "x" ? "Drag to make the map wider or narrower" : "Drag to make the map taller or shorter"}
      aria-valuenow={axis === "x" ? Math.round(size.width * 100) : (size.height ?? undefined)}
      tabIndex={0}
      title={`${axis === "x" ? "Drag to resize the map's width" : "Drag to resize the map's height"} · double-click to reset`}
      onPointerDown={(event) => {
        dragging.current = true;
        event.currentTarget.setPointerCapture(event.pointerId);
        event.preventDefault();
      }}
      onPointerMove={(event) => { if (dragging.current) fromPointer(event); }}
      onPointerUp={(event) => {
        dragging.current = false;
        event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onPointerCancel={() => { dragging.current = false; }}
      onDoubleClick={onReset}
      onKeyDown={onKey}
    >
      <span aria-hidden />
    </div>
  );
}
