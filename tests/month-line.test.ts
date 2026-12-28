import { describe, expect, it } from "vitest";
import { computeMonthLine, describeMonthDay, describeMonthLine, type MonthLineInput } from "@/lib/finance/month-line";
import type { ISODate, Minor } from "@/types/models";

/**
 * The month line is the one place in Owwy that draws a trajectory rather than
 * a balance, so the sums behind it carry more weight than usual: a line that
 * is a little wrong is worse than no line, because it still looks confident.
 */

const peso = (minor: Minor) => `₱${(minor / 100).toLocaleString("en-PH", { maximumFractionDigits: 0 })}`;

function line(overrides: Partial<MonthLineInput> & { spend?: Record<number, number> } = {}) {
  const { spend = {}, ...rest } = overrides;
  const byDay = new Map<ISODate, Minor>();
  for (const [day, amount] of Object.entries(spend)) byDay.set(`2026-11-${String(day).padStart(2, "0")}` as ISODate, amount);
  return computeMonthLine({
    month: "2026-11",
    today: "2026-11-10",
    byDay,
    budgeted: 30_000_00,
    safeToSpend: 0,
    ...rest,
  });
}

describe("the month line", () => {
  it("falls from the pool by what was spent each day", () => {
    const result = line({ spend: { 1: 1_000_00, 2: 500_00, 5: 2_000_00 } });
    expect(result.pool).toBe(30_000_00);
    expect(result.points[0].level).toBe(29_000_00);
    expect(result.points[1].level).toBe(28_500_00);
    expect(result.points[2].level).toBe(28_500_00);
    expect(result.points[4].level).toBe(26_500_00);
    expect(result.spent).toBe(3_500_00);
    expect(result.left).toBe(26_500_00);
  });

  it("plans an even pace that lands exactly on nothing", () => {
    const result = line();
    expect(result.points[result.dayCount - 1].plan).toBe(0);
    expect(result.points[Math.floor(result.dayCount / 2) - 1].plan).toBe(15_000_00);
  });

  it("gives today its share of what is left, rounded down", () => {
    // 10 November: nine days gone, 21 of 30 still to come.
    const result = line({ spend: { 1: 1_000_00 } });
    expect(result.daysLeft).toBe(21);
    expect(result.todaysShare).toBe(Math.floor(29_000_00 / 21));
    // Rounding down means the days still to come can never claim more than there is.
    expect(result.todaysShare * result.daysLeft).toBeLessThanOrEqual(29_000_00);
  });

  it("takes what has already gone today out of today's share", () => {
    const result = line({ spend: { 10: 400_00 } });
    expect(result.spentToday).toBe(400_00);
    expect(result.leftToday).toBe(result.todaysShare - 400_00);
  });

  it("measures the day against an even pace, not against zero", () => {
    const steady = line({ spend: { 1: 1_000_00, 2: 1_000_00, 3: 1_000_00 } });
    // Three thousand spent by the 10th, where an even pace would have spent ten.
    expect(steady.againstPlan).toBe(steady.points[9].level - steady.points[9].plan);
    expect(steady.againstPlan).toBeGreaterThan(0);
    expect(steady.mood).toBe("bright");
  });

  it("goes below zero rather than pretending the plan held", () => {
    const blown = line({ spend: { 3: 35_000_00 } });
    expect(blown.left).toBe(-5_000_00);
    expect(blown.low).toBe(-5_000_00);
    expect(blown.mood).toBe("over");
    // Nothing is shared out once the pool is gone.
    expect(blown.todaysShare).toBe(0);
    expect(describeMonthLine(blown, peso)).toBe("₱5,000 past the month's plan.");
  });

  it("calls it low when less than an average day is left", () => {
    const nearly = line({ spend: { 2: 29_900_00 } });
    expect(nearly.left).toBe(100_00);
    expect(nearly.left).toBeLessThanOrEqual(Math.floor(nearly.pool / nearly.dayCount));
    expect(nearly.mood).toBe("low");
  });

  it("does not call the last day of a healthy month low", () => {
    // On the 30th, today's share *is* everything left — which would make
    // every month end on a warning if the rule were written that way.
    const last = line({ today: "2026-11-30", spend: { 2: 25_000_00 } });
    expect(last.daysLeft).toBe(1);
    expect(last.left).toBe(5_000_00);
    expect(last.todaysShare).toBe(5_000_00);
    expect(last.mood).toBe("bright");
  });

  it("says plainly when it is behind the pace", () => {
    const behind = line({ spend: { 2: 20_000_00 } });
    expect(behind.mood).toBe("even");
    expect(describeMonthLine(behind, peso)).toMatch(/behind an even pace/);
  });
});

describe("where the pool comes from", () => {
  it("prefers the budgets you set, and says so", () => {
    const result = line({ budgeted: 24_000_00, safeToSpend: 9_999_00, spend: { 1: 1_000_00 } });
    expect(result.source).toBe("budgets");
    expect(result.pool).toBe(24_000_00);
  });

  it("falls back to what you have spent plus what is still safe to spend", () => {
    const result = line({ budgeted: 0, safeToSpend: 8_000_00, spend: { 1: 1_000_00, 4: 2_000_00 } });
    expect(result.source).toBe("safeToSpend");
    expect(result.pool).toBe(11_000_00);
    // Which means the line is standing exactly on Safe to Spend today.
    expect(result.left).toBe(8_000_00);
  });

  it("draws nothing at all on a fresh install", () => {
    const result = line({ budgeted: 0, safeToSpend: 0 });
    expect(result.source).toBe("none");
    expect(result.pool).toBe(0);
    expect(result.mood).toBe("waiting");
    expect(describeMonthLine(result, peso)).toMatch(/Set a budget/);
  });
});

describe("placing today", () => {
  it("puts the cursor on today's day of the month", () => {
    expect(line({ today: "2026-11-01" }).todayIndex).toBe(1);
    expect(line({ today: "2026-11-30" }).todayIndex).toBe(30);
  });

  it("shows a month already past in full", () => {
    const result = line({ today: "2026-12-04" });
    expect(result.todayIndex).toBe(30);
    expect(result.cursorDate).toBe("2026-11-30");
    expect(result.daysLeft).toBe(1);
  });

  it("knows February, and leap years", () => {
    expect(computeMonthLine({ month: "2027-02", today: "2027-02-10", byDay: new Map(), budgeted: 100_00, safeToSpend: 0 }).dayCount).toBe(28);
    expect(computeMonthLine({ month: "2028-02", today: "2028-02-10", byDay: new Map(), budgeted: 100_00, safeToSpend: 0 }).dayCount).toBe(29);
  });

  it("marks the days that have not happened yet", () => {
    const result = line();
    expect(result.points[9].future).toBe(false);
    expect(result.points[10].future).toBe(true);
  });
});

describe("reading a day out loud", () => {
  it("says what went out, what was left, and how that compared", () => {
    const result = line({ spend: { 3: 600_00 } });
    expect(describeMonthDay(result, 3, peso)).toBe("Day 3: ₱600 spent, ₱29,400 left, ₱2,400 ahead of an even pace.");
  });

  it("does not claim a quiet day was busy", () => {
    expect(describeMonthDay(line(), 2, peso)).toMatch(/^Day 2: nothing spent/);
  });

  it("says a future day is still to come", () => {
    expect(describeMonthDay(line(), 25, peso)).toBe("Day 25: still to come.");
  });

  it("keeps a day inside the month however it is asked for", () => {
    expect(describeMonthDay(line(), 0, peso)).toMatch(/^Day 1:/);
    expect(describeMonthDay(line(), 99, peso)).toMatch(/^Day 30:/);
  });
});
