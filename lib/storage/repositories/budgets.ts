import { addMonthKey } from "@/lib/dates";
import { planBudgetCopy } from "@/lib/finance/budgets";
import { createId } from "@/lib/utils/id";
import type { Budget, BudgetPeriod, ID, Minor, MonthKey } from "@/types/models";
import { getDB } from "../db";
import { budgetSchema, validate } from "../schemas";

/**
 * Creates or updates the budget for a category in a month.
 *
 * `label` is what this budget is for when the category is a catch-all.
 * Passing `undefined` keeps whatever label is already there; passing an
 * empty string clears it.
 */
export async function setBudget(categoryId: ID, month: MonthKey, amount: Minor, label?: string, period: BudgetPeriod = "month"): Promise<Budget> {
  const db = getDB();
  return db.transaction("rw", db.budgets, db.categories, async () => {
    const category = await db.categories.get(categoryId);
    if (!category || category.kind !== "expense") throw new Error("Budgets can only be set for spending categories.");
    const mine = await db.budgets.where("[month+categoryId]").equals([month, categoryId]).toArray();
    const existing = mine.find((b) => b.period === period);
    const nextLabel = label === undefined ? (existing?.label ?? mine[0]?.label) : label.trim() || undefined;
    const budget = validate(budgetSchema, {
      id: existing?.id ?? createId("bud"),
      categoryId,
      month,
      period,
      amount,
      paused: existing?.paused ?? false,
      label: nextLabel,
      createdAt: existing?.createdAt ?? Date.now(),
    });
    await db.budgets.put(budget);
    return budget;
  });
}

/**
 * Budgets a category either as one monthly limit or as a limit per cut-off,
 * in a single write.
 *
 * A category is one or the other, never both: two budgets covering the same
 * days would be counted twice in every total. So whichever way you go, the
 * other way's rows are removed as part of the same transaction.
 */
export async function setCategoryBudget(
  categoryId: ID,
  month: MonthKey,
  plan: { kind: "month"; amount: Minor } | { kind: "cutoff"; first: Minor; second: Minor },
  label?: string,
): Promise<void> {
  const db = getDB();
  await db.transaction("rw", db.budgets, db.categories, async () => {
    const category = await db.categories.get(categoryId);
    if (!category || category.kind !== "expense") throw new Error("Budgets can only be set for spending categories.");

    const mine = await db.budgets.where("[month+categoryId]").equals([month, categoryId]).toArray();
    const keep: BudgetPeriod[] = plan.kind === "month" ? ["month"] : ["first", "second"];
    const nextLabel = label === undefined ? mine[0]?.label : label.trim() || undefined;
    const amounts: Record<BudgetPeriod, Minor> = plan.kind === "month" ? { month: plan.amount, first: 0, second: 0 } : { month: 0, first: plan.first, second: plan.second };

    const rows = keep.map((period) => {
      const existing = mine.find((b) => b.period === period);
      return validate(budgetSchema, {
        id: existing?.id ?? createId("bud"),
        categoryId,
        month,
        period,
        amount: amounts[period],
        paused: existing?.paused ?? false,
        label: nextLabel,
        createdAt: existing?.createdAt ?? Date.now(),
      });
    });

    const stale = mine.filter((b) => !keep.includes(b.period)).map((b) => b.id);
    if (stale.length) await db.budgets.bulkDelete(stale);
    await db.budgets.bulkPut(rows);
  });
}

/** Pauses or resumes every budget a category has this month. */
export async function setBudgetPaused(id: ID, paused: boolean): Promise<void> {
  const db = getDB();
  await db.transaction("rw", db.budgets, async () => {
    const budget = await db.budgets.get(id);
    if (!budget) return;
    const mine = await db.budgets.where("[month+categoryId]").equals([budget.month, budget.categoryId]).toArray();
    await db.budgets.bulkPut(mine.map((b) => ({ ...b, paused })));
  });
}

/** Removes a category's budget for the month, both cut-offs included. */
export async function deleteBudget(id: ID): Promise<Budget[]> {
  const db = getDB();
  return db.transaction("rw", db.budgets, async () => {
    const budget = await db.budgets.get(id);
    if (!budget) return [];
    const mine = await db.budgets.where("[month+categoryId]").equals([budget.month, budget.categoryId]).toArray();
    await db.budgets.bulkDelete(mine.map((b) => b.id));
    return mine;
  });
}

export async function restoreBudget(budgets: Budget[]): Promise<void> {
  await getDB().budgets.bulkPut(budgets);
}

/** Copies last month's budgets into `month`. Returns how many categories were covered. */
export async function copyBudgetsFromPreviousMonth(month: MonthKey): Promise<number> {
  const db = getDB();
  return db.transaction("rw", db.budgets, async () => {
    const all = await db.budgets.toArray();
    const toCopy = planBudgetCopy(all, addMonthKey(month, -1), month);
    const now = Date.now();
    await db.budgets.bulkAdd(
      toCopy.map((b) => ({ id: createId("bud"), categoryId: b.categoryId, month, period: b.period, amount: b.amount, paused: b.paused, label: b.label, createdAt: now })),
    );
    return new Set(toCopy.map((b) => b.categoryId)).size;
  });
}
