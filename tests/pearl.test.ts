import { describe, expect, it } from "vitest";
import { goalPearlMood } from "@/lib/finance/labels";
import { highlightPoint, mixLight, PEARL_DESCRIPTION, PEARL_MOODS, pearlGradient, rgbToCss, shade, type PearlMood } from "@/lib/pearl";

/**
 * The pearl says things with light instead of words, which makes it exactly
 * the kind of thing that can quietly stop saying them — a sign flip or a
 * clamp and every mood renders the same pale ball. These pin down the parts
 * that carry the meaning.
 */

const MOODS = Object.keys(PEARL_MOODS) as PearlMood[];
const brightness = ({ r, g, b }: { r: number; g: number; b: number }) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

describe("shading", () => {
  it("is brightest square on to the light and darkest facing away", () => {
    for (const mood of MOODS) {
      const light = PEARL_MOODS[mood];
      expect(brightness(shade(light, 1, true)), mood).toBeGreaterThanOrEqual(brightness(shade(light, 0, true)));
      expect(brightness(shade(light, 0, true)), mood).toBeGreaterThanOrEqual(brightness(shade(light, -1, true)));
    }
  });

  it("stays inside the range a screen can show", () => {
    for (const mood of MOODS) {
      for (const facing of [-1, -0.3, 0, 0.5, 1]) {
        for (const channel of Object.values(shade(PEARL_MOODS[mood], facing, false))) {
          expect(channel).toBeGreaterThanOrEqual(0);
          expect(channel).toBeLessThanOrEqual(255);
        }
      }
    }
  });

  it("never closes the dark side up completely", () => {
    // Fill light is what keeps a pearl from reading as a hole in the page.
    expect(brightness(shade(PEARL_MOODS.bright, -1, false))).toBeGreaterThan(0);
  });

  it("splits white light into colour where the terminator runs", () => {
    const edge = shade(PEARL_MOODS.bright, 0.12, true);
    expect(edge.r).toBeGreaterThan(edge.b);
    const face = shade(PEARL_MOODS.bright, 1, true);
    // Square on, the three channels are within a shade of each other.
    expect(Math.abs(face.r - face.b)).toBeLessThan(Math.abs(edge.r - edge.b) + 4);
  });

  it("lifts the shadows on a pale page, so the ball is not a hole", () => {
    expect(brightness(shade(PEARL_MOODS.bright, -0.6, false))).toBeGreaterThan(brightness(shade(PEARL_MOODS.bright, -0.6, true)));
  });

  it("cools the red channel's rivals when money is past its limit", () => {
    const calm = shade({ ...PEARL_MOODS.bright, alarm: 0 }, 0.8, true);
    const alarmed = shade({ ...PEARL_MOODS.bright, alarm: 1 }, 0.8, true);
    expect(alarmed.g).toBeLessThan(calm.g);
    expect(alarmed.b).toBeLessThan(calm.b);
    expect(alarmed.r).toBe(calm.r);
  });

  it("writes a colour a browser will take", () => {
    expect(rgbToCss({ r: 12, g: 240, b: 3 })).toBe("rgb(12 240 3)");
  });
});

describe("where the light stands", () => {
  it("puts the highlight on the ball when the light is in front", () => {
    const point = highlightPoint(PEARL_MOODS.bright);
    expect(Math.hypot(point.x, point.y)).toBeLessThan(1);
    // Up and to the left, as the mood describes.
    expect(point.x).toBeLessThan(0);
    expect(point.y).toBeLessThan(0);
  });

  it("puts it on the rim when the light is behind, which is what makes a crescent", () => {
    for (const mood of ["low", "over", "waiting"] as const) {
      expect(Math.hypot(...Object.values(highlightPoint(PEARL_MOODS[mood])))).toBeCloseTo(1, 5);
    }
  });

  it("centres it when the light is straight on", () => {
    expect(highlightPoint({ x: 0, y: 0, z: 1, key: 1, fill: 0, film: 1, rim: 0, alarm: 0 })).toEqual({ x: 0, y: 0 });
  });

  it("gives every mood a different arrangement", () => {
    const seen = new Set(MOODS.map((mood) => JSON.stringify(PEARL_MOODS[mood])));
    expect(seen.size).toBe(MOODS.length);
  });

  it("says out loud what it is showing", () => {
    for (const mood of MOODS) expect(PEARL_DESCRIPTION[mood], mood).toBeTruthy();
  });
});

describe("the gradient handed to the browser", () => {
  it("covers the whole ball from wherever the highlight sits", () => {
    for (const mood of MOODS) {
      const gradient = pearlGradient(PEARL_MOODS[mood], true);
      const away = Math.hypot(gradient.cx, gradient.cy);
      expect(gradient.r, mood).toBeGreaterThanOrEqual(away + 1 - 1e-6);
    }
  });

  it("runs its stops from 0 to 1, in order", () => {
    const { stops } = pearlGradient(PEARL_MOODS.bright, false, 8);
    expect(stops).toHaveLength(9);
    expect(stops[0].offset).toBe(0);
    expect(stops[stops.length - 1].offset).toBe(1);
    for (let i = 1; i < stops.length; i++) expect(stops[i].offset).toBeGreaterThan(stops[i - 1].offset);
  });

  it("starts lit and ends in shadow where the light is in front", () => {
    const { stops } = pearlGradient(PEARL_MOODS.bright, true, 12);
    const read = (css: string) => css.match(/\d+/g)!.map(Number);
    const first = read(stops[0].color);
    const last = read(stops[stops.length - 1].color);
    expect(brightness({ r: first[0], g: first[1], b: first[2] })).toBeGreaterThan(brightness({ r: last[0], g: last[1], b: last[2] }));
  });

  it("is eclipsed when the light is behind", () => {
    const brightest = (mood: PearlMood) =>
      Math.max(
        ...pearlGradient(PEARL_MOODS[mood], true, 12).stops.map((s) => {
          const [r, g, b] = s.color.match(/\d+/g)!.map(Number);
          return brightness({ r, g, b });
        }),
      );
    expect(brightest("over")).toBeLessThan(brightest("bright") * 0.35);
  });
});

describe("moving from one mood to another", () => {
  it("lands exactly on each end", () => {
    expect(mixLight(PEARL_MOODS.bright, PEARL_MOODS.over, 0)).toEqual(PEARL_MOODS.bright);
    expect(mixLight(PEARL_MOODS.bright, PEARL_MOODS.over, 1)).toEqual(PEARL_MOODS.over);
  });

  it("passes through the middle rather than jumping", () => {
    const half = mixLight(PEARL_MOODS.bright, PEARL_MOODS.over, 0.5);
    expect(half.alarm).toBe(0.5);
    expect(half.z).toBeCloseTo((PEARL_MOODS.bright.z + PEARL_MOODS.over.z) / 2, 6);
  });

  it("will not be pushed past either end", () => {
    expect(mixLight(PEARL_MOODS.bright, PEARL_MOODS.over, 3)).toEqual(PEARL_MOODS.over);
    expect(mixLight(PEARL_MOODS.bright, PEARL_MOODS.over, -2)).toEqual(PEARL_MOODS.bright);
  });
});

describe("a goal's pearl", () => {
  it("is lit all the way round only once the goal is reached", () => {
    expect(goalPearlMood("complete", 100)).toBe("whole");
    expect(goalPearlMood("onTrack", 99)).not.toBe("whole");
  });

  it("waits while nothing has been put in", () => {
    expect(goalPearlMood("onTrack", 0)).toBe("waiting");
    expect(goalPearlMood("noDeadline", 0)).toBe("waiting");
  });

  it("dims as a goal slips", () => {
    expect(goalPearlMood("onTrack", 40)).toBe("bright");
    expect(goalPearlMood("behind", 40)).toBe("even");
    expect(goalPearlMood("overdue", 40)).toBe("low");
  });
});
