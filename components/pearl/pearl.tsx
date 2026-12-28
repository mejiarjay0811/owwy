"use client";

import { useId } from "react";
import { useMediaQuery } from "@/hooks/use-media-query";
import { useResolvedTheme } from "@/hooks/use-resolved-theme";
import { highlightPoint, PEARL_DESCRIPTION, PEARL_MOODS, pearlGradient, rgbToCss, shade, type PearlLight, type PearlMood } from "@/lib/pearl";
import { cn } from "@/lib/utils/cn";

/**
 * A pearl, drawn.
 *
 * The idea is from Pearl, one of Bryl Lim's MIT-licensed SwiftUI templates:
 * a mark with no face, which speaks through where its light stands. In Owwy
 * it is an instrument rather than a mascot — the owl keeps that job — so it
 * only ever appears where it is reporting something: riding the month line,
 * and growing inside a savings goal.
 *
 * Everything is one `<svg>` in sphere units (a viewBox from −1 to 1), so the
 * maths in `lib/pearl` can be used as it stands and the mark scales to any
 * size without a second set of numbers.
 */
export function Pearl({
  mood,
  size = 20,
  className,
  label,
  still = false,
}: {
  mood: PearlMood;
  size?: number;
  className?: string;
  /** Leave unset for a decorative mark; the caller usually labels the whole figure. */
  label?: string;
  /** Stops the light drifting, for a mark that is already moving. */
  still?: boolean;
}) {
  const dark = useResolvedTheme() === "dark";
  const calm = useMediaQuery("(prefers-reduced-motion: reduce)", true) || still;
  const raw = useId().replace(/[^a-zA-Z0-9]/g, "");
  const light = PEARL_MOODS[mood];

  return (
    <svg
      width={size}
      height={size}
      viewBox="-1.25 -1.25 2.5 2.5"
      className={cn("pearl-mark shrink-0 overflow-visible", !calm && "pearl-breathing", className)}
      role={label ? "img" : "presentation"}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <PearlBody light={light} dark={dark} id={raw} />
    </svg>
  );
}

/**
 * The sphere itself, in sphere units, for callers that already own an `<svg>`
 * — the month line draws the pearl inside the chart so it can sit on the path.
 */
export function PearlBody({ light, dark, id, opacity = 1 }: { light: PearlLight; dark: boolean; id: string; opacity?: number }) {
  const gradient = pearlGradient(light, dark);
  const highlight = highlightPoint(light);
  // The rim light sits opposite the key light, on the edge the key can't reach.
  const away = Math.hypot(highlight.x, highlight.y) || 1;
  const rim = { x: (-highlight.x / away) * 0.92, y: (-highlight.y / away) * 0.92 };
  const rimColor = light.alarm > 0.5 ? "var(--negative)" : rgbToCss(shade(light, 1, dark));
  // The halo is light spilling into the room. A pale room already has light
  // everywhere, and an unlit pearl's halo there is the colour of the pearl —
  // which is how the eclipsed one came to sit in a grey smudge on white.
  const halo = rgbToCss(shade({ ...light, key: light.key * 0.8 }, 0.9, dark));

  return (
    <g opacity={opacity}>
      <defs>
        <radialGradient id={`${id}-body`} gradientUnits="userSpaceOnUse" cx={gradient.cx} cy={gradient.cy} r={gradient.r}>
          {gradient.stops.map((stop) => (
            <stop key={stop.offset} offset={stop.offset} stopColor={stop.color} />
          ))}
        </radialGradient>
        {/* A rim light is a thin bright edge on the side the key light can't
            reach, not a bloom over half the ball — so the arc is masked to
            the far side rather than faded from a point. */}
        <linearGradient id={`${id}-rimreach`} gradientUnits="userSpaceOnUse" x1={-rim.x} y1={-rim.y} x2={rim.x} y2={rim.y}>
          <stop offset="0" stopColor="#000000" />
          <stop offset="0.52" stopColor="#000000" />
          <stop offset="1" stopColor="#ffffff" />
        </linearGradient>
        <mask id={`${id}-rimmask`} maskUnits="userSpaceOnUse" x="-1.2" y="-1.2" width="2.4" height="2.4">
          <rect x="-1.2" y="-1.2" width="2.4" height="2.4" fill={`url(#${id}-rimreach)`} />
        </mask>
        {dark ? (
          <radialGradient id={`${id}-halo`} gradientUnits="userSpaceOnUse" cx={highlight.x * 0.4} cy={highlight.y * 0.4} r={1.9}>
            <stop offset="0.35" stopColor={halo} stopOpacity={0.3} />
            <stop offset="1" stopColor={halo} stopOpacity={0} />
          </radialGradient>
        ) : null}
      </defs>

      {dark ? <circle cx="0" cy="0" r="1.9" fill={`url(#${id}-halo)`} /> : null}
      <circle cx="0" cy="0" r="1" fill={`url(#${id}-body)`} />
      {light.rim > 0.01 ? (
        <g mask={`url(#${id}-rimmask)`} opacity={light.rim}>
          <circle cx="0" cy="0" r="0.94" fill="none" stroke={rimColor} strokeWidth="0.12" opacity="0.5" />
          <circle cx="0" cy="0" r="0.95" fill="none" stroke={rimColor} strokeWidth="0.055" />
        </g>
      ) : null}
      {/* Nacre is glass over shell: the edge stays a shade darker than the face. */}
      <circle cx="0" cy="0" r="0.99" fill="none" stroke={dark ? "rgb(0 0 0 / 0.35)" : "rgb(20 20 24 / 0.1)"} strokeWidth="0.03" />
    </g>
  );
}

/** The whole sentence a pearl is saying, for a label or a screen reader. */
export function pearlLabel(mood: PearlMood, context: string): string {
  return `${context}. Pearl, ${PEARL_DESCRIPTION[mood]}.`;
}

/**
 * A savings goal: the pearl grows a layer with every deposit, inside the
 * outline of the size it will be when the goal is reached.
 */
export function GrowingPearl({
  percent,
  layers,
  size = 112,
  label,
  className,
}: {
  /** 0–100. */
  percent: number;
  /** How many deposits have been made, so the growth has grain. */
  layers: number;
  size?: number;
  label: string;
  className?: string;
}) {
  const dark = useResolvedTheme() === "dark";
  const calm = useMediaQuery("(prefers-reduced-motion: reduce)", true);
  const raw = useId().replace(/[^a-zA-Z0-9]/g, "");
  const share = Math.min(100, Math.max(0, percent)) / 100;
  const mood: PearlMood = share >= 1 ? "whole" : share >= 0.5 ? "bright" : share > 0 ? "even" : "waiting";
  const light = PEARL_MOODS[mood];
  // A pearl grows by laying nacre over its whole surface, so the money saved
  // is its volume, not its width. Width alone makes an eighth look like half.
  const radius = Math.max(0.16, Math.cbrt(share));
  const rings = Array.from({ length: Math.min(6, Math.max(0, layers - 1)) }, (_, index) => radius * ((index + 1) / (Math.min(6, Math.max(1, layers)) + 1)));

  return (
    <svg
      width={size}
      height={size}
      viewBox="-1.25 -1.25 2.5 2.5"
      className={cn("shrink-0 overflow-visible", !calm && "pearl-breathing", className)}
      role="img"
      aria-label={`${label} ${Math.round(percent)}% saved. Pearl, ${PEARL_DESCRIPTION[mood]}.`}
    >
      {/* The size it will be when it is finished. */}
      <circle cx="0" cy="0" r="1" fill="none" stroke="currentColor" strokeWidth="0.018" opacity={0.3} strokeDasharray="0.06 0.05" />
      <g style={{ transform: `scale(${radius})`, transformOrigin: "center", transition: calm ? undefined : "transform 700ms var(--ease-soft)" }}>
        <PearlBody light={light} dark={dark} id={raw} />
      </g>
      {/* Every deposit left a layer behind. */}
      {rings.map((r) => (
        <circle key={r} cx="0" cy="0" r={r} fill="none" stroke={dark ? "rgb(255 255 255 / 0.12)" : "rgb(20 20 24 / 0.07)"} strokeWidth="0.012" />
      ))}
    </svg>
  );
}
