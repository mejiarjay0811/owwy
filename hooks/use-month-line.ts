"use client";

import { useMemo } from "react";
import { useFinance } from "@/hooks/use-finance";
import { computeMonthLine, type MonthLine } from "@/lib/finance/month-line";

/**
 * This month, as one falling line.
 *
 * Reads only numbers Owwy already derives — the month's spending by day, the
 * budget total and Safe to Spend — so the line can never disagree with the
 * figures printed beside it.
 */
export function useMonthLine(): MonthLine {
  const { state } = useFinance();
  return useMemo(
    () =>
      computeMonthLine({
        month: state.month,
        today: state.today,
        byDay: state.thisMonth.byDay,
        budgeted: state.budgetTotals.budgeted,
        safeToSpend: state.safeToSpend.amount,
      }),
    [state.month, state.today, state.thisMonth.byDay, state.budgetTotals.budgeted, state.safeToSpend.amount],
  );
}
