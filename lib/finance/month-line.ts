import { daysInMonth, dayInMonth, monthKey } from "@/lib/dates";
import type { ISODate, Minor, MonthKey } from "@/types/models";

/**
 * The month as one falling line.
 *
 * Adapted from the `MonthOutlook`/`MonthSeries` idea in Pearl, one of Bryl
 * Lim's MIT-licensed SwiftUI app templates
 * (https://github.com/bryllim/swiftui-app-templates). The arithmetic below is
 * Owwy's own — it is fed by Owwy's budgets and Safe to Spend rather than
 * Pearl's ledger — but the shape of the answer is Pearl's: a pool for the
 * month, a share for today, and the month so far drawn against an even plan.
 *
 * Why a line at all. A single "safe to spend" figure says where you stand and
 * nothing about how you got there. Two people with ₱3,000 left on the 20th are
 * in completely different situations if one has been coasting and the other
 * spent ₱9,000 last weekend. The line is the second number.
 */

/** Where the light stands on the pearl. Matches Pearl's own vocabulary. */
export type MonthMood = "bright" | "even" | "low" | "over" | "waiting";

export interface MonthDayPoint {
  date: ISODate;
  /** 1 … dayCount. */
  day: number;
  /** Spent on this day alone. */
  spent: Minor;
  /** Money left at the end of this day. Negative once the pool runs out. */
  level: Minor;
  /** Where an even pace would have left you at the end of this day. */
  plan: Minor;
  /** After today — no spending recorded, so the line stops before it. */
  future: boolean;
}

export type MonthPoolSource = "budgets" | "safeToSpend" | "none";

export interface MonthLine {
  month: MonthKey;
  dayCount: number;
  /** 1 … dayCount. The last day of the month for a month already past. */
  todayIndex: number;
  /** Today, or the month's last day when looking back. */
  cursorDate: ISODate;
  source: MonthPoolSource;
  /** Everyday money for the whole month. */
  pool: Minor;
  /** Spent from the 1st up to and including today. */
  spent: Minor;
  /** pool − spent. Negative when the pool is gone. */
  left: Minor;
  /** Spent today alone. */
  spentToday: Minor;
  /** What is left divided over the days still to come, today included. */
  todaysShare: Minor;
  /** todaysShare − spentToday. Negative once today's share is used up. */
  leftToday: Minor;
  /** level(today) − plan(today). Positive means ahead of an even pace. */
  againstPlan: Minor;
  /** Days still to come, today included. */
  daysLeft: number;
  points: MonthDayPoint[];
  /** Chart bounds, already including the plan line and zero. */
  low: Minor;
  high: Minor;
  mood: MonthMood;
}

export interface MonthLineInput {
  month: MonthKey;
  /** Used to place the cursor. A date outside the month clamps to its edge. */
  today: ISODate;
  /** Spending per day, as `PeriodSummary.byDay` gives it. */
  byDay: ReadonlyMap<ISODate, Minor>;
  /** Total budgeted across categories for this month, if any. */
  budgeted: Minor;
  /** Safe to spend right now. Only used when nothing is budgeted. */
  safeToSpend: Minor;
}

/**
 * Where the pool comes from, in order of preference:
 *
 *  1. **Your budgets.** If you have told Owwy what the month is meant to cost,
 *     that is the plan, and the line is simply how the month is tracking
 *     against it. It is allowed to go below zero — that is the whole point.
 *  2. **What you have spent plus what is still safe to spend.** Both numbers
 *     are already on screen elsewhere, so adding them invents nothing. It does
 *     lean conservative late in a pay period, because Safe to Spend stops at
 *     your next income; the caption in the UI says so.
 *
 * With neither — a brand-new install — there is no pool and the pearl waits.
 */
export function computeMonthLine(input: MonthLineInput): MonthLine {
  const { month, byDay } = input;
  const [year, monthNumber] = month.split("-").map(Number);
  const dayCount = daysInMonth(year, monthNumber);

  const todayIndex = clampDay(monthKey(input.today) === month ? Number(input.today.slice(8, 10)) : input.today < month ? 1 : dayCount, dayCount);
  const cursorDate = dayInMonth(year, monthNumber, todayIndex);

  let spent = 0;
  let spentToday = 0;
  let spentBeforeToday = 0;
  const cumulative: Minor[] = [];
  for (let day = 1; day <= dayCount; day++) {
    const date = dayInMonth(year, monthNumber, day);
    const amount = byDay.get(date) ?? 0;
    if (day < todayIndex) spentBeforeToday += amount;
    if (day === todayIndex) spentToday = amount;
    if (day <= todayIndex) spent += amount;
    cumulative.push((cumulative[day - 2] ?? 0) + amount);
  }

  const source: MonthPoolSource = input.budgeted > 0 ? "budgets" : input.safeToSpend > 0 || spent > 0 ? "safeToSpend" : "none";
  const pool = source === "budgets" ? input.budgeted : source === "safeToSpend" ? spent + Math.max(0, input.safeToSpend) : 0;

  const points: MonthDayPoint[] = [];
  for (let day = 1; day <= dayCount; day++) {
    points.push({
      date: dayInMonth(year, monthNumber, day),
      day,
      spent: byDay.get(dayInMonth(year, monthNumber, day)) ?? 0,
      level: pool - cumulative[day - 1],
      // An even pace spends the pool flat across the month, landing on zero.
      plan: Math.round(pool * (1 - day / dayCount)),
      future: day > todayIndex,
    });
  }

  const daysLeft = dayCount - todayIndex + 1;
  const left = pool - spent;
  // Shares round down, so the days still to come never add up to more than
  // there is. A pool already overspent has nothing to share out.
  const todaysShare = Math.max(0, Math.floor((pool - spentBeforeToday) / daysLeft));
  const today = points[todayIndex - 1];
  const againstPlan = today.level - today.plan;

  const drawn = points.slice(0, todayIndex);
  const levels = drawn.map((p) => p.level);
  const high = Math.max(pool, 0, ...levels);
  const low = Math.min(0, ...levels);

  return {
    month,
    dayCount,
    todayIndex,
    cursorDate,
    source,
    pool,
    spent,
    left,
    spentToday,
    todaysShare,
    leftToday: todaysShare - spentToday,
    againstPlan,
    daysLeft,
    points,
    low,
    high,
    mood: moodFor({ pool, left, dayCount, againstPlan, source }),
  };
}

function moodFor({
  pool,
  left,
  dayCount,
  againstPlan,
  source,
}: {
  pool: Minor;
  left: Minor;
  dayCount: number;
  againstPlan: Minor;
  source: MonthPoolSource;
}): MonthMood {
  if (source === "none" || pool <= 0) return "waiting";
  if (left < 0) return "over";
  // Less than one average day of the month's own money still in hand. Measured
  // against the month rather than against today's share, because on the last
  // day of the month those are the same number and every month would end low.
  if (left <= Math.floor(pool / dayCount)) return "low";
  return againstPlan >= 0 ? "bright" : "even";
}

/** One plain sentence about where the month stands. Used in the UI and read aloud. */
export function describeMonthLine(line: MonthLine, format: (minor: Minor) => string): string {
  switch (line.mood) {
    case "waiting":
      return "Set a budget, or let Safe to Spend work out your month, and the line starts here.";
    case "over":
      return `${format(-line.left)} past the month's plan.`;
    case "low":
      return `${format(line.left)} left for ${line.daysLeft} day${line.daysLeft === 1 ? "" : "s"} — about a day's worth.`;
    case "bright":
      return `${format(line.againstPlan)} ahead of an even pace.`;
    case "even":
      return `${format(-line.againstPlan)} behind an even pace.`;
  }
}

/** What a single day on the line says, for the read-out and for screen readers. */
export function describeMonthDay(line: MonthLine, day: number, format: (minor: Minor) => string): string {
  const point = line.points[clampDay(day, line.dayCount) - 1];
  const gap = point.level - point.plan;
  const pace = gap === 0 ? "exactly on an even pace" : gap > 0 ? `${format(gap)} ahead of an even pace` : `${format(-gap)} behind`;
  const spent = point.spent > 0 ? `${format(point.spent)} spent` : "nothing spent";
  if (point.future) return `Day ${point.day}: still to come.`;
  if (point.level < 0) return `Day ${point.day}: ${spent}, ${format(-point.level)} past the plan.`;
  return `Day ${point.day}: ${spent}, ${format(point.level)} left, ${pace}.`;
}

function clampDay(day: number, dayCount: number): number {
  return Math.min(Math.max(Number.isFinite(day) ? day : 1, 1), dayCount);
}
