import { describe, expect, it } from "vitest";
import { budgetModeOf, computeBudgetProgress, computeBudgetTotals, currentBudgets, splitByPeriod } from "@/lib/finance/budgets";
import { cutoffOf, periodDates, periodDays, periodElapsedPercent, periodLabel, periodName, periodRange } from "@/lib/finance/cutoff";
import { monthlyScheduledIncome, computePayday, scheduledAmount } from "@/lib/finance/payday";
import { summarizeMonth } from "@/lib/finance/summary";
import { DEFAULT_CATEGORIES } from "@/lib/defaults/categories";
import type { Budget, IncomeSchedule } from "@/types/models";
import { account, P, tx } from "./fixtures";

const budget = (categoryId: string, amount: number, period: Budget["period"] = "month", month = "2026-09"): Budget => ({
  id: `b_${categoryId}_${period}`,
  categoryId,
  month,
  period,
  amount: P(amount),
  paused: false,
  createdAt: 0,
});

const spending = (month = new Map<string, number>(), first = new Map<string, number>(), second = new Map<string, number>()) => ({ month, first, second });

describe("cutting the month in two", () => {
  it("puts the 15th in the first cut-off and the 16th in the second", () => {
    expect(cutoffOf("2026-09-01")).toBe("first");
    expect(cutoffOf("2026-09-15")).toBe("first");
    expect(cutoffOf("2026-09-16")).toBe("second");
    expect(cutoffOf("2026-09-30")).toBe("second");
  });

  it("covers every day of the month between the two, whatever its length", () => {
    for (const month of ["2026-02", "2024-02", "2026-04", "2026-01"]) {
      const first = periodRange(month, "first");
      const second = periodRange(month, "second");
      const whole = periodRange(month, "month");
      expect(first.from).toBe(whole.from);
      expect(second.to).toBe(whole.to);
      // No day is in both, and none falls between them.
      expect(Number(second.from.slice(8, 10))).toBe(Number(first.to.slice(8, 10)) + 1);
      expect(periodDays(month, "first") + periodDays(month, "second")).toBe(periodDays(month, "month"));
    }
  });

  it("knows February is short and leap years are shorter still", () => {
    expect(periodDays("2026-02", "second")).toBe(13); // 16th–28th
    expect(periodDays("2024-02", "second")).toBe(14); // 16th–29th
    expect(periodDays("2026-01", "second")).toBe(16); // 16th–31st
    expect(periodDays("2026-04", "first")).toBe(15);
  });

  it("counts today as spent when measuring how far in you are", () => {
    // The first day of a cut-off is one day's worth gone, not none: what you
    // spent today is already in the figure this gets compared against.
    expect(periodElapsedPercent("2026-09", "first", "2026-09-01")).toBeCloseTo(100 / 15);
    expect(periodElapsedPercent("2026-09", "first", "2026-09-15")).toBe(100);
    expect(periodElapsedPercent("2026-09", "second", "2026-09-16")).toBeCloseTo(100 / 15);
    expect(periodElapsedPercent("2026-09", "second", "2026-09-30")).toBe(100);
    // Outside the period entirely.
    expect(periodElapsedPercent("2026-09", "second", "2026-09-10")).toBe(0);
    expect(periodElapsedPercent("2026-09", "first", "2026-09-20")).toBe(100);
  });

  it("says which days it means", () => {
    expect(periodName("first")).toBe("Cut-off 1");
    expect(periodDates("2026-09", "first")).toBe("Sep 1–15");
    expect(periodDates("2026-09", "second")).toBe("Sep 16–30");
    expect(periodDates("2026-02", "second")).toBe("Feb 16–28");
    expect(periodLabel("2026-09", "second")).toBe("Cut-off 2 · Sep 16–30");
    expect(periodLabel("2026-09", "month")).toBe("Sep 1–30");
  });
});

describe("budgets that run per cut-off", () => {
  it("measures each half against its own spending, not the month's", () => {
    const progress = computeBudgetProgress(
      [budget("cat_food", 2000, "first"), budget("cat_food", 3000, "second")],
      DEFAULT_CATEGORIES,
      spending(new Map([["cat_food", P(4000)]]), new Map([["cat_food", P(1800)]]), new Map([["cat_food", P(2200)]])),
      "2026-09",
      "2026-09-20",
    );
    const first = progress.find((p) => p.budget.period === "first")!;
    const second = progress.find((p) => p.budget.period === "second")!;
    expect(first.spent).toBe(P(1800));
    expect(second.spent).toBe(P(2200));
    // The first cut-off is over, so it reads as fully elapsed and 90% used.
    expect(first.elapsed).toBe(100);
    expect(first.percent).toBe(90);
    // The second is 5 days into 15.
    expect(second.elapsed).toBeCloseTo((5 / 15) * 100);
    expect(second.status).toBe("watch");
  });

  it("judges pace against the cut-off, so a fast start is caught in week one", () => {
    const progress = computeBudgetProgress(
      [budget("cat_food", 3000, "second")],
      DEFAULT_CATEGORIES,
      spending(undefined, undefined, new Map([["cat_food", P(2000)]])),
      "2026-09",
      "2026-09-18",
    );
    // 67% of the cut-off used on day 3 of 15 — against the whole month this
    // would have read as merely 60% on day 18, which is nearly on pace.
    expect(progress[0].percent).toBeCloseTo(66.67, 1);
    expect(progress[0].status).toBe("watch");
  });

  it("adds both cut-offs together for the month's total", () => {
    const progress = computeBudgetProgress(
      [budget("cat_food", 2000, "first"), budget("cat_food", 3000, "second"), budget("cat_transport", 1500)],
      DEFAULT_CATEGORIES,
      spending(new Map([["cat_transport", P(900)]]), new Map([["cat_food", P(1800)]]), new Map([["cat_food", P(2200)]])),
      "2026-09",
      "2026-09-20",
    );
    const totals = computeBudgetTotals(progress);
    expect(totals.budgeted).toBe(P(6500));
    expect(totals.spent).toBe(P(4900));
  });

  it("shows one cut-off at a time, with month-long budgets kept apart", () => {
    const progress = computeBudgetProgress(
      [budget("cat_food", 2000, "first"), budget("cat_food", 3000, "second"), budget("cat_rent", 8000)],
      DEFAULT_CATEGORIES,
      spending(),
      "2026-09",
      "2026-09-20",
    );
    const second = splitByPeriod(progress, "second");
    expect(second.shown.map((p) => p.budget.period)).toEqual(["second"]);
    expect(second.monthly.map((p) => p.budget.categoryId)).toEqual(["cat_rent"]);
    // The whole-month view shows everything, with nothing set aside.
    const whole = splitByPeriod(progress, "month");
    expect(whole.shown).toHaveLength(3);
    expect(whole.monthly).toHaveLength(0);
  });

  it("shows today's half of a cut-off budget, not both", () => {
    const progress = computeBudgetProgress(
      [budget("cat_food", 2000, "first"), budget("cat_food", 3000, "second"), budget("cat_rent", 8000)],
      DEFAULT_CATEGORIES,
      spending(),
      "2026-09",
      "2026-09-20",
    );
    const now = currentBudgets(progress, "2026-09-20");
    expect(now).toHaveLength(2);
    expect(now.find((p) => p.budget.categoryId === "cat_food")!.budget.period).toBe("second");
    // Earlier in the month it is the other one.
    expect(currentBudgets(progress, "2026-09-05").find((p) => p.budget.categoryId === "cat_food")!.budget.period).toBe("first");
    // A category budgeted monthly is itself, whatever the date.
    expect(now.find((p) => p.budget.categoryId === "cat_rent")!.budget.period).toBe("month");
  });

  it("knows how a category is budgeted", () => {
    const budgets = [budget("cat_food", 2000, "first"), budget("cat_food", 3000, "second"), budget("cat_rent", 8000)];
    expect(budgetModeOf(budgets, "cat_food", "2026-09")).toBe("cutoff");
    expect(budgetModeOf(budgets, "cat_rent", "2026-09")).toBe("month");
    expect(budgetModeOf(budgets, "cat_transport", "2026-09")).toBe(null);
    expect(budgetModeOf(budgets, "cat_food", "2026-10")).toBe(null);
  });
});

describe("spending split by cut-off", () => {
  it("files each expense in the half of the month it happened in", () => {
    const a = account({ id: "acc_1" });
    const summary = summarizeMonth(
      [
        tx({ type: "expense", amount: P(500), accountId: "acc_1", categoryId: "cat_food", date: "2026-09-03" }),
        tx({ type: "expense", amount: P(300), accountId: "acc_1", categoryId: "cat_food", date: "2026-09-15" }),
        tx({ type: "expense", amount: P(900), accountId: "acc_1", categoryId: "cat_food", date: "2026-09-16" }),
        tx({ type: "expense", amount: P(200), accountId: "acc_1", categoryId: "cat_transport", date: "2026-09-28" }),
      ],
      [a],
      [],
      "2026-09",
    );
    expect(summary.byCategory.get("cat_food")).toBe(P(1700));
    expect(summary.byCategoryCutoff.first.get("cat_food")).toBe(P(800));
    expect(summary.byCategoryCutoff.second.get("cat_food")).toBe(P(900));
    expect(summary.byCategoryCutoff.first.get("cat_transport")).toBeUndefined();
    expect(summary.byCategoryCutoff.second.get("cat_transport")).toBe(P(200));
  });

  it("adds back up to the month", () => {
    const a = account({ id: "acc_1" });
    const summary = summarizeMonth(
      Array.from({ length: 30 }, (_, i) => tx({ type: "expense", amount: P(100), accountId: "acc_1", categoryId: "cat_food", date: `2026-09-${String(i + 1).padStart(2, "0")}` })),
      [a],
      [],
      "2026-09",
    );
    const first = summary.byCategoryCutoff.first.get("cat_food") ?? 0;
    const second = summary.byCategoryCutoff.second.get("cat_food") ?? 0;
    expect(first + second).toBe(summary.byCategory.get("cat_food"));
    expect(first).toBe(P(1500));
  });
});

describe("pay that differs per cut-off", () => {
  const schedule: IncomeSchedule = { frequency: "semimonthly", paydays: [1, 16], amounts: [P(14000), P(16000)] };

  it("expects the figure that belongs to the payday it lands on", () => {
    expect(scheduledAmount(schedule, "2026-09-01")).toBe(P(14000));
    expect(scheduledAmount(schedule, "2026-09-16")).toBe(P(16000));
    expect(scheduledAmount(schedule, "2026-09-20")).toBe(null);
  });

  it("reads a payday of 31 as the last day, whatever the month", () => {
    const lastDay: IncomeSchedule = { frequency: "semimonthly", paydays: [15, 31], amounts: [P(12000), P(18000)] };
    expect(scheduledAmount(lastDay, "2026-09-30")).toBe(P(18000));
    expect(scheduledAmount(lastDay, "2026-02-28")).toBe(P(18000));
    expect(scheduledAmount(lastDay, "2024-02-29")).toBe(P(18000));
    expect(scheduledAmount(lastDay, "2026-02-27")).toBe(null);
  });

  it("totals a month of it", () => {
    expect(monthlyScheduledIncome(schedule)).toBe(P(30000));
    expect(monthlyScheduledIncome({ frequency: "weekly", paydays: [], amounts: [P(5000)] })).toBe(Math.round((P(5000) * 52) / 12));
    expect(monthlyScheduledIncome({ frequency: "monthly", paydays: [30] })).toBe(0);
  });

  it("tells the payday widget what to expect without an automation", () => {
    const info = computePayday(schedule, [], [], "2026-09-10");
    expect(info.date).toBe("2026-09-16");
    expect(info.expectedAmount).toBe(P(16000));
    expect(info.basis).toBe("schedule");
  });

  it("still prefers an automation, which is a real planned amount", () => {
    const info = computePayday(
      schedule,
      [
        {
          id: "r1",
          name: "Salary",
          type: "income",
          amount: P(17500),
          accountId: "acc_1",
          categoryId: "cat_salary",
          note: "",
          frequency: "monthly",
          startDate: "2026-01-16",
          nextDate: "2026-09-16",
          anchorDay: 16,
          mode: "auto",
          active: true,
          createdAt: 0,
          updatedAt: 0,
        },
      ],
      [],
      "2026-09-10",
    );
    expect(info.expectedAmount).toBe(P(17500));
    expect(info.basis).toBe("automation");
  });

  it("falls back to the last payslip when the schedule says nothing", () => {
    const bare: IncomeSchedule = { frequency: "semimonthly", paydays: [1, 16] };
    const info = computePayday(bare, [], [tx({ type: "income", amount: P(13200), accountId: "acc_1", categoryId: "cat_salary", date: "2026-09-01" })], "2026-09-10");
    expect(info.expectedAmount).toBe(P(13200));
    expect(info.basis).toBe("last-payday");
  });
});
