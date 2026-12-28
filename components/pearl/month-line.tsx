"use client";

import { useCallback, useId, useRef, useState } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useResolvedTheme } from "@/hooks/use-resolved-theme";
import { describeMonthDay, type MonthLine as MonthLineData } from "@/lib/finance/month-line";
import { PEARL_MOODS } from "@/lib/pearl";
import { cn } from "@/lib/utils/cn";
import type { Minor } from "@/types/models";
import { PearlBody } from "./pearl";

/**
 * The month as one line, with a pearl riding it.
 *
 * Adapted from `SpendingLine` and `SpendingDrawing` in Pearl, one of Bryl
 * Lim's MIT-licensed SwiftUI templates. Most of the line is dim; light gathers
 * where the pearl is, spills onto the space below it, and turns red where the
 * money ran out. Drag along it — or step it with the arrow keys — to read any
 * day of the month.
 *
 * Drawn in a fixed 480×190 user space and scaled to the card, so the pearl
 * stays round at every width and there is nothing to measure before the first
 * paint.
 */

const W = 480;
const H = 190;
const TOP = 30;
const BOTTOM = 34;
const LEFT = 2;
const RIGHT = 34;
/** How far the light trails behind the pearl, and how little runs ahead of it. */
const BEHIND = { rest: 190, held: 100 };
const AHEAD = 40;

/**
 * How far the spill reaches, across the window it is allowed into. A bell that
 * is flat at both ends, peaking just behind the pearl.
 */
const REACH = Array.from({ length: 13 }, (_, step) => {
  const offset = step / 12;
  return { offset, strength: Number(Math.pow(Math.sin(Math.PI * Math.pow(offset, 1.6)), 1.7).toFixed(4)) };
});

export function MonthLine({ line, format, className }: { line: MonthLineData; format: (minor: Minor) => string; className?: string }) {
  const dark = useResolvedTheme() === "dark";
  const calm = useMediaQuery("(prefers-reduced-motion: reduce)", true);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const frame = useRef<SVGSVGElement>(null);
  const [day, setDay] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const cursorDay = day ?? line.todayIndex;
  const scrubbed = day !== null && day !== line.todayIndex;
  const point = line.points[cursorDay - 1];
  const over = point.level < 0;

  const span = Math.max(1, line.high - line.low);
  const x = (d: number) => LEFT + (d / line.dayCount) * (W - LEFT - RIGHT);
  const y = (value: Minor) => H - BOTTOM - ((value - line.low) / span) * (H - TOP - BOTTOM);
  const floor = y(0);

  // The month so far, eased just enough that single days read as a curve and
  // never by more than the line's own width, so it stays over the true amount.
  const drawn = line.points.slice(0, line.todayIndex);
  const exact = [{ x: x(0), y: y(line.pool) }, ...drawn.map((p) => ({ x: x(p.day), y: y(p.level) }))];
  const eased = ease(exact, (H - TOP - BOTTOM) * 0.016);
  const path = smoothPath(eased);
  const last = eased[eased.length - 1];
  // The spill carries on past the last day at the plan's own slope, so the
  // light closes round the pearl instead of ending in a wall where the line
  // stops. It runs out exactly where the mask below stops letting it through.
  // Never past the chart's own right edge: the svg has to let the pearl's halo
  // out, so anything that runs over spills onto the card behind it.
  const past = Math.max(12, Math.min(AHEAD * 2, W - last.x - 2));
  const slope = (floor - y(Math.max(line.pool, 0))) / Math.max(1, W - LEFT - RIGHT);
  const pool = [
    path,
    `L${(last.x + past).toFixed(2)},${(last.y + slope * past).toFixed(2)}`,
    `L${(last.x + past).toFixed(2)},${H}`,
    `L${eased[0].x.toFixed(2)},${H}`,
    "Z",
  ].join(" ");

  const cursor = { x: x(cursorDay), y: heightAt(eased, x(cursorDay)) };
  const behind = dragging || scrubbed ? BEHIND.held : BEHIND.rest;
  const split = behind / (behind + AHEAD);
  const spill = over ? "var(--negative)" : "var(--pearl-glow)";

  const move = useCallback(
    (clientX: number) => {
      const box = frame.current?.getBoundingClientRect();
      if (!box || box.width === 0) return;
      const units = ((clientX - box.left) / box.width) * W;
      const raw = Math.round(((units - LEFT) / (W - LEFT - RIGHT)) * line.dayCount);
      setDay(Math.min(line.todayIndex, Math.max(1, raw)));
    },
    [line.dayCount, line.todayIndex],
  );

  const step = (delta: number) => setDay(Math.min(line.todayIndex, Math.max(1, cursorDay + delta)));

  const onKeyDown = (event: React.KeyboardEvent) => {
    const keys: Record<string, () => void> = {
      ArrowLeft: () => step(-1),
      ArrowDown: () => step(-1),
      ArrowRight: () => step(1),
      ArrowUp: () => step(1),
      PageDown: () => step(-7),
      PageUp: () => step(7),
      Home: () => setDay(1),
      End: () => setDay(line.todayIndex),
      Escape: () => setDay(null),
    };
    const action = keys[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  const reading = describeMonthDay(line, cursorDay, format);

  /** The nacre run across the line. `core` is what the middle of it is made of. */
  const run = (gradientId: string, core: string, alarm: boolean) => (
    <linearGradient id={gradientId} gradientUnits="userSpaceOnUse" x1={cursor.x - behind} y1="0" x2={cursor.x + AHEAD} y2="0">
      {alarm ? (
        <>
          <stop offset="0" stopColor="var(--negative)" stopOpacity="0" />
          <stop offset={split * 0.7} stopColor="var(--negative)" stopOpacity="0.75" />
          <stop offset={split} stopColor="var(--negative)" stopOpacity="1" />
          <stop offset="1" stopColor="var(--negative)" stopOpacity="0" />
        </>
      ) : (
        <>
          <stop offset="0" stopColor="var(--nacre-rose)" stopOpacity="0" />
          <stop offset={split * 0.42} stopColor="var(--nacre-rose)" stopOpacity="0.6" />
          <stop offset={split * 0.72} stopColor="var(--nacre-blue)" stopOpacity="0.9" />
          <stop offset={split * 0.94} stopColor={core} stopOpacity="1" />
          <stop offset={split} stopColor={core} stopOpacity="1" />
          <stop offset={split + (1 - split) * 0.5} stopColor="var(--nacre-green)" stopOpacity="0.55" />
          <stop offset="1" stopColor="var(--nacre-green)" stopOpacity="0" />
        </>
      )}
    </linearGradient>
  );

  return (
    <figure className={cn("m-0", className)}>
      <div
        role="slider"
        tabIndex={0}
        aria-label="The month so far, day by day. Drag it or use the arrow keys to read a day."
        aria-valuemin={1}
        aria-valuemax={line.todayIndex}
        aria-valuenow={cursorDay}
        aria-valuetext={reading}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
          move(event.clientX);
        }}
        onPointerMove={(event) => dragging && move(event.clientX)}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        className="relative touch-pan-y rounded-2xl outline-none select-none focus-visible:ring-2 focus-visible:ring-focus"
        style={{ cursor: "ew-resize" }}
      >
        <svg ref={frame} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" aria-hidden>
          <defs>
            {run(`${id}-crisp`, "var(--pearl-core)", false)}
            {run(`${id}-glow`, "var(--pearl-glow)", false)}
            {run(`${id}-alarm`, "var(--negative)", true)}
            {/* Light spilling off the lit part of the line onto the space below it. */}
            <linearGradient id={`${id}-spill`} gradientUnits="userSpaceOnUse" x1="0" y1={cursor.y - 8} x2="0" y2={Math.min(cursor.y + 95, H)}>
              <stop offset="0" stopColor={spill} stopOpacity={dark ? 0.34 : 0.26} />
              <stop offset="0.55" stopColor={spill} stopOpacity={dark ? 0.1 : 0.08} />
              <stop offset="1" stopColor={spill} stopOpacity="0" />
            </linearGradient>
            {/* …and only near the pearl, so the spill never shows a shape of its
                own. The window opens and closes with a curve that is flat at
                both ends; a straight ramp leaves a seam the eye picks out even
                where the brightness itself is continuous. */}
            <linearGradient id={`${id}-reach`} gradientUnits="userSpaceOnUse" x1={cursor.x - behind} y1="0" x2={cursor.x + past} y2="0">
              {REACH.map(({ offset, strength }) => (
                <stop key={offset} offset={offset} stopColor="#ffffff" stopOpacity={strength} />
              ))}
            </linearGradient>
            {/* Generous on every side: a mask region that stops at the chart's
                own edges leaves a straight line where the glow is cut off. */}
            <mask id={`${id}-nearPearl`} maskUnits="userSpaceOnUse" x={-120} y={-120} width={W + 240} height={H + 240}>
              <rect x={-120} y={-120} width={W + 240} height={H + 240} fill={`url(#${id}-reach)`} />
            </mask>
            <filter id={`${id}-wide`} x="-25%" y="-60%" width="150%" height="220%">
              <feGaussianBlur stdDeviation="6" />
            </filter>
            <filter id={`${id}-near`} x="-25%" y="-60%" width="150%" height="220%">
              <feGaussianBlur stdDeviation="2" />
            </filter>
            <clipPath id={`${id}-above`}>
              <rect x={-40} y={-40} width={W + 80} height={floor + 40} />
            </clipPath>
            <clipPath id={`${id}-below`}>
              <rect x={-40} y={floor} width={W + 80} height={H - floor + 40} />
            </clipPath>
          </defs>

          {/* An even pace: straight from the whole month's money down to nothing. */}
          <line x1={x(0)} y1={y(Math.max(line.pool, 0))} x2={x(line.dayCount)} y2={floor} stroke="var(--pearl-dim)" strokeWidth="1" strokeDasharray="1 5" strokeLinecap="round" />
          <text x={W - 2} y={Math.max(14, floor - 9)} textAnchor="end" className="fill-ink-3" style={{ fontSize: 12, fontWeight: 600 }}>
            Plan
          </text>
          {line.low < 0 ? <line x1={0} y1={floor} x2={W} y2={floor} stroke="var(--line-strong)" strokeWidth="1" /> : null}

          {/* No blur here on purpose. A gradient is already soft, and blurring
              it only pushes light past the mask's edge, where it gets cut. */}
          <g data-part="spill" mask={`url(#${id}-nearPearl)`}>
            <path d={pool} fill={`url(#${id}-spill)`} />
          </g>

          {/* The whole month so far, quietly. */}
          <g data-part="dim" clipPath={`url(#${id}-above)`}>
            <path d={path} fill="none" stroke="var(--pearl-dim)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </g>
          <g clipPath={`url(#${id}-below)`}>
            <path d={path} fill="none" stroke="var(--negative)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.5" />
          </g>

          {/* And lit, where the pearl is. */}
          {(["above", "below"] as const).map((half) => {
            const lit = `url(#${id}-${half === "below" ? "alarm" : "glow"})`;
            return (
              <g key={half} data-part={`lit-${half}`} clipPath={`url(#${id}-${half})`}>
                <path d={path} fill="none" stroke={lit} strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" opacity={dark ? 0.8 : 0.72} filter={`url(#${id}-wide)`} />
                <path d={path} fill="none" stroke={lit} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" opacity={dark ? 0.85 : 0.8} filter={`url(#${id}-near)`} />
                <path d={path} fill="none" stroke={`url(#${id}-${half === "below" ? "alarm" : "crisp"})`} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            );
          })}

          {scrubbed ? <line x1={cursor.x} y1={8} x2={cursor.x} y2={H - 22} stroke="var(--ink-3)" strokeWidth="1" opacity="0.55" /> : null}

          {/* The transform goes on the attribute, not in CSS: Safari only grew
              CSS transforms on SVG children recently. The transition still
              animates the attribute as a property wherever that is supported. */}
          <g transform={`translate(${cursor.x.toFixed(2)} ${cursor.y.toFixed(2)}) scale(11)`} style={{ transition: calm || dragging ? undefined : "transform 420ms var(--ease-soft)" }}>
            <PearlBody light={PEARL_MOODS[over ? "over" : line.mood]} dark={dark} id={`${id}-pearl`} />
          </g>

          <text x={x(0)} y={H - 4} className="fill-ink-3" style={{ fontSize: 12, fontWeight: 600 }}>
            1
          </text>
          <text x={x(line.dayCount)} y={H - 4} textAnchor="end" className="fill-ink-3" style={{ fontSize: 12, fontWeight: 600 }}>
            {line.dayCount}
          </text>
        </svg>
      </div>

      <figcaption className="mt-1 flex min-h-11 flex-wrap items-center justify-between gap-2">
        <p className="text-callout text-ink-2" aria-live="polite">
          {scrubbed ? reading : reading.replace(/^Day \d+:/, "Today:")}
        </p>
        {scrubbed ? (
          <button type="button" onClick={() => setDay(null)} className="press min-h-11 shrink-0 rounded-full bg-surface-2 px-3.5 text-caption font-semibold text-ink-2 hover:bg-surface-3">
            Back to today
          </button>
        ) : null}
      </figcaption>
    </figure>
  );
}

/**
 * Smooths the steps between ordinary days, but never by more than `limit`, so
 * the line is always drawn over the amount it is reporting.
 */
function ease(points: { x: number; y: number }[], limit: number): { x: number; y: number }[] {
  if (points.length < 3) return points;
  const current = points.map((p) => ({ ...p }));
  for (let pass = 0; pass < 3; pass++) {
    const previous = current.map((p) => ({ ...p }));
    for (let index = 1; index < current.length - 1; index++) {
      const average = (previous[index - 1].y + 2 * previous[index].y + previous[index + 1].y) / 4;
      current[index].y = Math.min(Math.max(average, points[index].y - limit), points[index].y + limit);
    }
  }
  return current;
}

/** A cubic through the points, with level control handles. */
function smoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`;
  let d = `M${points[0].x.toFixed(2)},${points[0].y.toFixed(2)}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const gap = (b.x - a.x) / 3;
    d += ` C${(a.x + gap).toFixed(2)},${a.y.toFixed(2)} ${(b.x - gap).toFixed(2)},${b.y.toFixed(2)} ${b.x.toFixed(2)},${b.y.toFixed(2)}`;
  }
  return d;
}

/** The height of the eased line at a given x, by walking its segments. */
function heightAt(points: { x: number; y: number }[], at: number): number {
  if (points.length === 0) return 0;
  if (at <= points[0].x) return points[0].y;
  for (let i = 1; i < points.length; i++) {
    if (at <= points[i].x) {
      const a = points[i - 1];
      const b = points[i];
      const share = b.x === a.x ? 0 : (at - a.x) / (b.x - a.x);
      return a.y + (b.y - a.y) * share;
    }
  }
  return points[points.length - 1].y;
}
