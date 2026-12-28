/**
 * The pearl: a drawn sphere that says where you stand with light alone.
 *
 * Ported from `PearlLight`, `PearlMood` and `PearlShade` in Pearl, one of Bryl
 * Lim's SwiftUI app templates, used under the MIT licence:
 *
 *   Copyright (c) 2026 Bryl Lim
 *   https://github.com/bryllim/swiftui-app-templates
 *
 * The full permission notice is in NOTICE.md at the root of this repository.
 *
 * Pearl shades the sphere pixel by pixel on a background thread. The web can't
 * afford that for a mark that redraws while you drag, so this samples the same
 * shading function along one line and hands the results to an SVG radial
 * gradient. A gradient is isotropic in screen distance and a real sphere isn't,
 * so the terminator is a little rounder than Pearl's — at the sizes Owwy uses
 * it (20px on the month line, 112px on a goal) the difference doesn't show.
 *
 * Nothing here touches the DOM, so it is all unit-testable.
 */

/** Where the room's light stands, seen from the pearl. */
export interface PearlLight {
  /** Right, down, and towards the viewer. Need not be a unit vector. */
  x: number;
  y: number;
  z: number;
  /** Strength of the key light. */
  key: number;
  /** Directionless light, so the dark side never closes up completely. */
  fill: number;
  /** How strongly the surface splits light into rose, blue and green. */
  film: number;
  /** A thin light from behind. */
  rim: number;
  /** 0 is white light; 1 is the red of money past its limit. */
  alarm: number;
}

/** What the pearl has to say. */
export type PearlMood = "bright" | "even" | "low" | "over" | "waiting" | "whole";

export const PEARL_MOODS: Record<PearlMood, PearlLight> = {
  /** On or ahead of plan: lit high and full. */
  bright: { x: -0.42, y: -0.78, z: 0.62, key: 1, fill: 0.02, film: 1, rim: 0.1, alarm: 0 },
  /** A little behind: the light has moved round to the side. */
  even: { x: -0.86, y: -0.5, z: 0.24, key: 0.95, fill: 0.012, film: 1, rim: 0.08, alarm: 0 },
  /** Not much left: a crescent. */
  low: { x: -0.72, y: -0.66, z: -0.66, key: 1, fill: 0.008, film: 0.9, rim: 0.05, alarm: 0 },
  /** Past the limit: eclipsed, with a red edge. */
  over: { x: 0.1, y: -0.82, z: -0.72, key: 0.05, fill: 0.005, film: 0.1, rim: 0.9, alarm: 1 },
  /** Nothing here yet. */
  waiting: { x: -0.06, y: -1, z: -0.62, key: 1, fill: 0.004, film: 0.22, rim: 0.05, alarm: 0 },
  /** A goal reached: lit from everywhere it can be. */
  whole: { x: -0.2, y: -0.62, z: 0.9, key: 1.15, fill: 0.06, film: 1.25, rim: 0.3, alarm: 0 },
};

/** Said out loud, because a light is no use to someone who can't see it. */
export const PEARL_DESCRIPTION: Record<PearlMood, string> = {
  bright: "fully lit",
  even: "lit from the side",
  low: "a thin crescent",
  over: "dark, with a red edge",
  waiting: "unlit",
  whole: "brightly lit, all the way round",
};

export interface RGB {
  r: number;
  g: number;
  b: number;
}

function normalise(light: PearlLight): [number, number, number] {
  const length = Math.hypot(light.x, light.y, light.z);
  return length > 1e-4 ? [light.x / length, light.y / length, light.z / length] : [0, 0, 1];
}

function bell(value: number, middle: number, width: number): number {
  const distance = (value - middle) / width;
  return Math.exp(-distance * distance);
}

/** From light, where adding works, to screen colour. Bright values roll off rather than clip. */
function screen(channel: number): number {
  const rolled = 1 - Math.exp(-Math.max(channel, 0) * 1.2);
  const encoded = rolled <= 0.0031308 ? rolled * 12.92 : 1.055 * Math.pow(rolled, 1 / 2.4) - 0.055;
  return Math.min(1, Math.max(0, encoded));
}

/**
 * Screen colour for a piece of surface turned `facing` of the way towards the
 * light, where 1 is square on and anything below 0 faces away.
 */
export function shade(light: PearlLight, facing: number, dark: boolean): RGB {
  // Light soaks a little way into nacre, so it reaches past the geometric edge of shadow.
  const wrap = 0.16;
  const soaked = Math.max((facing + wrap) / (1 + wrap), 0);
  const lit = light.key * Math.pow(soaked, 1.35) * (dark ? 1.35 : 1.75);
  // Pale walls lift the shadow a little. Any more and the ball goes flat.
  const fill = dark ? light.fill : 0.045 + light.fill * 2.6;

  // Shadow falls off cool, and the edge of the light runs through rose before it turns white.
  const edge = bell(facing, 0.12, 0.2) * light.film;
  const shoulder = bell(facing, 0.5, 0.22) * light.film;
  const warm = 1 - light.alarm * (dark ? 0.24 : 0.1);

  return {
    r: Math.round(255 * screen((lit + 0.95 * fill) * (1 + edge * 0.12 - shoulder * 0.04))),
    g: Math.round(255 * screen((0.985 * lit + 0.98 * fill) * (1 - edge * 0.08 + shoulder * 0.01) * warm)),
    b: Math.round(255 * screen((0.965 * lit + 1.05 * fill) * (1 + edge * 0.02 + shoulder * 0.05) * warm)),
  };
}

export function rgbToCss({ r, g, b }: RGB): string {
  return `rgb(${r} ${g} ${b})`;
}

/**
 * Where the brightest point sits, in sphere units: (0,0) is the centre and the
 * edge is at distance 1. A light from behind puts it on the rim.
 */
export function highlightPoint(light: PearlLight): { x: number; y: number } {
  const [lx, ly, lz] = normalise(light);
  const across = Math.hypot(lx, ly);
  if (across < 1e-4) return { x: 0, y: 0 };
  if (lz > 0) return { x: lx, y: ly };
  return { x: lx / across, y: ly / across };
}

export interface GradientStop {
  /** 0 at the highlight, 1 at the far edge of the gradient. */
  offset: number;
  color: string;
}

export interface PearlGradient {
  /** Gradient centre, in sphere units. */
  cx: number;
  cy: number;
  /** Gradient radius, in sphere units. */
  r: number;
  stops: GradientStop[];
}

/**
 * The sphere as one radial gradient, sampled from `shade` along the line that
 * runs from the highlight through the middle and out the other side.
 */
export function pearlGradient(light: PearlLight, dark: boolean, steps = 16): PearlGradient {
  const unit = normalise(light);
  const centre = highlightPoint(light);
  const away = Math.hypot(centre.x, centre.y);
  // Far enough to reach the opposite edge of the ball from wherever it starts.
  const radius = away + 1;
  const direction = away < 1e-4 ? { x: 0, y: 1 } : { x: -centre.x / away, y: -centre.y / away };

  const stops: GradientStop[] = [];
  for (let step = 0; step <= steps; step++) {
    const offset = step / steps;
    let px = centre.x + direction.x * offset * radius;
    let py = centre.y + direction.y * offset * radius;
    // Stops past the ball's edge still need a colour, or the rim would jump.
    const distance = Math.hypot(px, py);
    if (distance > 1) {
      px /= distance;
      py /= distance;
    }
    const depth = Math.sqrt(Math.max(0, 1 - Math.min(1, px * px + py * py)));
    const facing = px * unit[0] + py * unit[1] + depth * unit[2];
    stops.push({ offset, color: rgbToCss(shade(light, facing, dark)) });
  }
  return { cx: centre.x, cy: centre.y, r: radius, stops };
}

/** Blends two lights, so a change of mood is the light moving rather than one picture swapped for another. */
export function mixLight(from: PearlLight, to: PearlLight, amount: number): PearlLight {
  const t = Math.min(1, Math.max(0, amount));
  // Land exactly on an end rather than a float's width away from it, so a
  // finished move leaves the pearl in the mood it was asked for.
  if (t <= 0) return { ...from };
  if (t >= 1) return { ...to };
  const at = (a: number, b: number) => a + (b - a) * t;
  return {
    x: at(from.x, to.x),
    y: at(from.y, to.y),
    z: at(from.z, to.z),
    key: at(from.key, to.key),
    fill: at(from.fill, to.fill),
    film: at(from.film, to.film),
    rim: at(from.rim, to.rim),
    alarm: at(from.alarm, to.alarm),
  };
}
