import { diffDays } from "@/lib/dates";
import type { IncomeSchedule, ISODate, Minor, RecurringTransaction, Transaction } from "@/types/models";
import { nextIncomeDate } from "./schedule";

export interface PaydayInfo {
  date: ISODate;
  daysLeft: number;
  /** Expected amount, when Owwy can tell (from an automation, your settings, or your last pay). */
  expectedAmount: Minor | null;
  /** Where the expected amount came from. */
  basis: "automation" | "schedule" | "last-payday" | null;
  /** Roughly how many days a pay cycle lasts, for progress rings. */
  cycleDays: number;
}

const CYCLE_DAYS: Record<IncomeSchedule["frequency"], number> = { weekly: 7, biweekly: 14, semimonthly: 15, monthly: 30, irregular: 30 };

/** How long until the next payday, and roughly how much is coming. */
export function computePayday(schedule: IncomeSchedule, recurring: readonly RecurringTransaction[], transactions: readonly Transaction[], today: ISODate): PaydayInfo {
  const date = nextIncomeDate(schedule, recurring, today);
  const daysLeft = Math.max(0, diffDays(today, date));
  const cycleDays = Math.max(CYCLE_DAYS[schedule.frequency], daysLeft);
  const scheduled = recurring.filter((r) => r.active && r.type === "income" && r.nextDate === date).reduce((t, r) => t + r.amount, 0);
  if (scheduled > 0) return { date, daysLeft, expectedAmount: scheduled, basis: "automation", cycleDays };

  // Paid twice a month is rarely paid the same twice: contributions and tax
  // land on one cut-off and not the other. So each payday carries its own
  // figure, and the one that matches this date is the one to expect.
  const fromSchedule = scheduledAmount(schedule, date);
  if (fromSchedule) return { date, daysLeft, expectedAmount: fromSchedule, basis: "schedule", cycleDays };

  // Otherwise use the most recent salary-like income.
  const lastPay = transactions
    .filter((t) => t.type === "income" && !t.receivableId && (t.categoryId === "cat_salary" || /salary|payroll|sweldo|pay/i.test(t.note)))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return {
    date,
    daysLeft,
    expectedAmount: lastPay?.amount ?? null,
    basis: lastPay ? "last-payday" : null,
    cycleDays,
  };
}

/**
 * What the schedule says to expect on `date`, if anything.
 *
 * Paydays are stored as days of the month, with 31 meaning "the last day", so
 * a payday of 31 matches February's 28th. The amounts run in the same order.
 */
export function scheduledAmount(schedule: IncomeSchedule, date: ISODate): Minor | null {
  const amounts = schedule.amounts;
  if (!amounts?.length) return null;
  if (schedule.frequency !== "monthly" && schedule.frequency !== "semimonthly") return amounts[0] || null;

  const day = Number(date.slice(8, 10));
  const [y, m] = date.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const index = schedule.paydays.findIndex((p) => Math.min(p, lastDay) === day);
  if (index < 0) return null;
  return amounts[index] || null;
}

/** Everything the schedule expects across one whole month. */
export function monthlyScheduledIncome(schedule: IncomeSchedule): Minor {
  if (!schedule.amounts?.length) return 0;
  const perPayday = schedule.amounts.slice(0, schedule.frequency === "semimonthly" ? 2 : 1);
  const total = perPayday.reduce((t, a) => t + (a || 0), 0);
  if (schedule.frequency === "weekly") return Math.round((total * 52) / 12);
  if (schedule.frequency === "biweekly") return Math.round((total * 26) / 12);
  return total;
}
