import { daysInMonth, monthEnd, monthStart } from "@/lib/dates";
import type { BudgetPeriod, ISODate, MonthKey } from "@/types/models";

/**
 * The month, cut in two.
 *
 * Most people here are paid twice a month, and the money from each payday has
 * to last until the next one. A single monthly budget can't say whether you
 * are fine or in trouble halfway through: ₱2,000 left of ₱5,000 on the 14th
 * is a problem, and on the 29th it is not.
 *
 * A cut-off is a half of the calendar month: the 1st to the 15th, and the
 * 16th to the last day. Not the stretch between your actual paydays — that
 * would run past the end of the month and leave a December budget being
 * spent in January, which no month total could then add up. Half-months stay
 * inside the month, so every figure Owwy already shows keeps working.
 */

/** The day the second cut-off begins. */
export const SECOND_CUTOFF_DAY = 16;

export const BUDGET_PERIODS: BudgetPeriod[] = ["month", "first", "second"];

/** The cut-off a date falls in. */
export function cutoffOf(date: ISODate): "first" | "second" {
  return Number(date.slice(8, 10)) < SECOND_CUTOFF_DAY ? "first" : "second";
}

/** The days a period covers, inclusive. */
export function periodRange(month: MonthKey, period: BudgetPeriod): { from: ISODate; to: ISODate } {
  if (period === "month") return { from: monthStart(month), to: monthEnd(month) };
  if (period === "first") return { from: monthStart(month), to: `${month}-${String(SECOND_CUTOFF_DAY - 1).padStart(2, "0")}` };
  return { from: `${month}-${String(SECOND_CUTOFF_DAY).padStart(2, "0")}`, to: monthEnd(month) };
}

/** How many days a period covers. */
export function periodDays(month: MonthKey, period: BudgetPeriod): number {
  const [y, m] = month.split("-").map(Number);
  const days = daysInMonth(y, m);
  if (period === "month") return days;
  if (period === "first") return SECOND_CUTOFF_DAY - 1;
  return days - SECOND_CUTOFF_DAY + 1;
}

/** What to call a period on its own — "Cut-off 1", say. */
export function periodName(period: BudgetPeriod): string {
  return period === "month" ? "Whole month" : period === "first" ? "Cut-off 1" : "Cut-off 2";
}

/** The dates a period covers, written out — "Dec 16–31". */
export function periodDates(month: MonthKey, period: BudgetPeriod, short = true): string {
  const { from, to } = periodRange(month, period);
  const name = new Date(`${month}-01T00:00:00`).toLocaleString("en-US", { month: short ? "short" : "long" });
  return `${name} ${Number(from.slice(8, 10))}–${Number(to.slice(8, 10))}`;
}

/** "Cut-off 2 · Dec 16–31", for a heading that has room for both. */
export function periodLabel(month: MonthKey, period: BudgetPeriod): string {
  return period === "month" ? periodDates(month, period) : `${periodName(period)} · ${periodDates(month, period)}`;
}

/**
 * How much of a period has passed as of `today`, 0–100.
 *
 * Today counts as spent, because what you have already spent today is in the
 * figure this is compared against. Day 15 of a 30-day month is 50%, and day 1
 * of a cut-off is one day's worth rather than none.
 */
export function periodElapsedPercent(month: MonthKey, period: BudgetPeriod, today: ISODate): number {
  const { from, to } = periodRange(month, period);
  if (today < from) return 0;
  if (today > to) return 100;
  const days = periodDays(month, period);
  const reached = Number(today.slice(8, 10)) - Number(from.slice(8, 10)) + 1;
  return (reached / days) * 100;
}

/** The period a date belongs to, given how the category is budgeted. */
export function periodFor(date: ISODate, perCutoff: boolean): BudgetPeriod {
  return perCutoff ? cutoffOf(date) : "month";
}
