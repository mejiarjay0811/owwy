import type { Budget, BudgetPeriod, Category, ID, ISODate, Minor, MonthKey } from "@/types/models";
import { cutoffOf, periodElapsedPercent } from "./cutoff";

export type BudgetStatus = "calm" | "watch" | "near" | "over";

/** Spending per category, for the whole month and for each cut-off. */
export interface BudgetSpending {
  month: Map<ID, Minor>;
  first: Map<ID, Minor>;
  second: Map<ID, Minor>;
}

export interface BudgetProgress {
  budget: Budget;
  category: Category | undefined;
  spent: Minor;
  remaining: Minor;
  /** 0–∞, 100 = exactly on budget. */
  percent: number;
  /**
   * Share of this budget's own stretch of the month that has elapsed, 0–100.
   * For a cut-off budget that's the half, not the month — otherwise a
   * first-cut-off budget would look slow all the way to the 15th.
   */
  elapsed: number;
  status: BudgetStatus;
  /** Projected spending by the end of this budget's period, at the current pace. */
  projected: Minor;
  /**
   * The cut-offs this row adds up, when it is a month-level roll-up of a
   * category budgeted per cut-off. Absent on an ordinary budget.
   */
  parts?: BudgetProgress[];
}

/**
 * Status considers both how much is used and how far into the period we are,
 * so 60% used on day 5 is flagged while 90% used on day 29 is fine.
 */
export function budgetStatus(percent: number, elapsed: number): BudgetStatus {
  if (percent > 100) return "over";
  if (percent >= 90) return "near";
  if (percent >= 50 && percent > elapsed + 15) return "watch";
  return "calm";
}

export function computeBudgetProgress(
  budgets: readonly Budget[],
  categories: readonly Category[],
  spending: BudgetSpending,
  month: MonthKey,
  today: string,
): BudgetProgress[] {
  const categoriesById = new Map(categories.map((c) => [c.id, c]));

  return budgets
    .filter((b) => b.month === month)
    .map((budget) => {
      const spent = spending[budget.period].get(budget.categoryId) ?? 0;
      const elapsed = periodElapsedPercent(month, budget.period, today);
      const percent = budget.amount > 0 ? (spent / budget.amount) * 100 : spent > 0 ? 999 : 0;
      const projected = elapsed > 0 && elapsed < 100 ? Math.round((spent / elapsed) * 100) : spent;
      return {
        budget,
        category: categoriesById.get(budget.categoryId),
        spent,
        remaining: budget.amount - spent,
        percent,
        elapsed,
        status: budget.paused ? "calm" : budgetStatus(percent, elapsed),
        projected,
      } satisfies BudgetProgress;
    })
    .sort((a, b) => Number(a.budget.paused) - Number(b.budget.paused) || b.percent - a.percent);
}

/** How much of `month` has passed as of `today` (0 before, 100 after). */
export function monthElapsedPercent(month: MonthKey, today: string): number {
  const current = today.slice(0, 7);
  if (current < month) return 0;
  if (current > month) return 100;
  const [y, m] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const day = Number(today.slice(8, 10));
  return (day / days) * 100;
}

export interface BudgetTotals {
  budgeted: Minor;
  spent: Minor;
  remaining: Minor;
  overCount: number;
  activeCount: number;
}

export function computeBudgetTotals(progress: readonly BudgetProgress[]): BudgetTotals {
  const totals: BudgetTotals = { budgeted: 0, spent: 0, remaining: 0, overCount: 0, activeCount: 0 };
  for (const p of progress) {
    if (p.budget.paused) continue;
    totals.activeCount++;
    totals.budgeted += p.budget.amount;
    totals.spent += p.spent;
    if (p.status === "over") totals.overCount++;
  }
  totals.remaining = totals.budgeted - totals.spent;
  return totals;
}

/**
 * How a category is budgeted this month: as one monthly limit, as a limit per
 * cut-off, or not at all. A category is never both — setting one clears the
 * other — so this reads the first budget found for it.
 */
export function budgetModeOf(budgets: readonly Budget[], categoryId: ID, month: MonthKey): "month" | "cutoff" | null {
  const mine = budgets.filter((b) => b.month === month && b.categoryId === categoryId);
  if (mine.length === 0) return null;
  return mine.some((b) => b.period !== "month") ? "cutoff" : "month";
}

/**
 * The budget for each category that covers today.
 *
 * A category budgeted per cut-off has a row for each half of the month. Only
 * one of them is the limit you are spending against right now, and anywhere
 * that shows "your budgets" rather than a month's worth of them wants that
 * one — otherwise the same category appears twice, once with a figure that
 * stopped moving on the 15th.
 */
export function currentBudgets(progress: readonly BudgetProgress[], today: ISODate): BudgetProgress[] {
  const now = cutoffOf(today);
  const byCategory = new Map<ID, BudgetProgress>();
  for (const p of progress) {
    const held = byCategory.get(p.budget.categoryId);
    if (!held || p.budget.period === now) byCategory.set(p.budget.categoryId, p);
  }
  return progress.filter((p) => byCategory.get(p.budget.categoryId) === p);
}

/**
 * One row per category for the whole-month view.
 *
 * A category budgeted per cut-off has two rows, and showing both under a
 * heading that says "the month" reads as two budgets for the same thing. So
 * they are added together here, keeping the halves on the row for anyone who
 * wants to see the split.
 */
export function combineForMonth(progress: readonly BudgetProgress[], month: MonthKey, today: string): BudgetProgress[] {
  const out: BudgetProgress[] = [];
  const halves = new Map<ID, BudgetProgress[]>();
  for (const p of progress) {
    if (p.budget.period === "month") {
      out.push(p);
      continue;
    }
    halves.set(p.budget.categoryId, [...(halves.get(p.budget.categoryId) ?? []), p]);
  }

  const elapsed = periodElapsedPercent(month, "month", today);
  for (const parts of halves.values()) {
    const amount = parts.reduce((t, p) => t + p.budget.amount, 0);
    const spent = parts.reduce((t, p) => t + p.spent, 0);
    const percent = amount > 0 ? (spent / amount) * 100 : spent > 0 ? 999 : 0;
    const paused = parts.every((p) => p.budget.paused);
    out.push({
      budget: { ...parts[0].budget, period: "month", amount, paused },
      category: parts[0].category,
      spent,
      remaining: amount - spent,
      percent,
      elapsed,
      status: paused ? "calm" : budgetStatus(percent, elapsed),
      projected: elapsed > 0 && elapsed < 100 ? Math.round((spent / elapsed) * 100) : spent,
      parts: [...parts].sort((a, b) => a.budget.period.localeCompare(b.budget.period)),
    });
  }
  return out.sort((a, b) => Number(a.budget.paused) - Number(b.budget.paused) || b.percent - a.percent);
}

/** The budgets to show for a chosen period, and the ones that cover the whole month. */
export function splitByPeriod(progress: readonly BudgetProgress[], period: BudgetPeriod, month?: MonthKey, today?: string): { shown: BudgetProgress[]; monthly: BudgetProgress[] } {
  if (period === "month") return { shown: month && today ? combineForMonth(progress, month, today) : [...progress], monthly: [] };
  return {
    shown: progress.filter((p) => p.budget.period === period),
    monthly: progress.filter((p) => p.budget.period === "month"),
  };
}

/** Budgets to create when copying `from` into `to`, skipping categories already budgeted. */
export function planBudgetCopy(budgets: readonly Budget[], from: MonthKey, to: MonthKey): Budget[] {
  const existing = new Set(budgets.filter((b) => b.month === to).map((b) => b.categoryId));
  return budgets.filter((b) => b.month === from && !existing.has(b.categoryId));
}
