"use client";

import { ChevronRight } from "lucide-react";
import Link from "@/components/ui/app-link";
import { Card, Money } from "@/components/ui/display";
import { useFinance } from "@/hooks/use-finance";
import { useMonthLine } from "@/hooks/use-month-line";
import { monthName } from "@/lib/dates";
import { describeMonthLine } from "@/lib/finance/month-line";
import { cn } from "@/lib/utils/cn";
import { MonthLine } from "./month-line";
import { Pearl } from "./pearl";

/**
 * "The month" — what is left of this month's everyday money, what today's
 * share of it is, and how the month has run so far against an even pace.
 *
 * The shape is Pearl's Home screen (MIT, Bryl Lim), rebuilt on Owwy's own
 * numbers and surfaces. One panel serves both the home screen and the Safe to
 * Spend page, so the two can't drift apart.
 */
export function MonthPanel({ className, heading = true }: { className?: string; heading?: boolean }) {
  const { state, fmt } = useFinance();
  const line = useMonthLine();
  const over = line.left < 0;

  const source =
    line.source === "budgets"
      ? `Your budgets for ${monthName(line.month)} come to ${fmt(line.pool, { whole: true })}.`
      : `${fmt(line.spent, { whole: true })} spent plus ${fmt(state.safeToSpend.amount, { whole: true })} still safe to spend. Safe to Spend stops at your next income, so this leans careful.`;

  return (
    <Card className={cn("p-5", className)} as="section">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {heading ? (
            <h2 className="text-eyebrow font-bold tracking-[0.12em] text-ink-3 uppercase">
              {over ? "Over for" : "Left for"} {monthName(line.month)}
            </h2>
          ) : (
            <p className="text-eyebrow font-bold tracking-[0.12em] text-ink-3 uppercase">{over ? "Over for" : "Left for"} {monthName(line.month)}</p>
          )}
          {line.mood === "waiting" ? (
            <p className="mt-1 text-title-3 font-bold">Nothing to draw yet</p>
          ) : (
            <p className={cn("mt-1 text-[2.25rem] leading-none font-extrabold tracking-tight", over && "text-negative")}>
              <Money value={Math.abs(line.left)} whole animate />
            </p>
          )}
        </div>
        <Pearl mood={line.mood} size={40} className="mt-1" />
      </div>

      {line.mood === "waiting" ? (
        <p className="mt-2 text-callout text-ink-2">{describeMonthLine(line, (m) => fmt(m, { whole: true }))}</p>
      ) : (
        <>
          <p className="mt-2 text-callout text-ink-2">
            {line.todaysShare <= 0 ? (
              <>Nothing is left for today — the month&apos;s money is already spent.</>
            ) : (
              <>
                <Money value={line.todaysShare} whole className="font-semibold text-ink" /> of it is for today
                {line.leftToday < 0 ? (
                  <> — {fmt(-line.leftToday, { whole: true })} over that already.</>
                ) : line.spentToday > 0 ? (
                  <>, and <Money value={line.leftToday} whole className="font-semibold text-ink" /> of that is still unspent.</>
                ) : (
                  <>, untouched so far.</>
                )}
              </>
            )}
          </p>
          <p className={cn("mt-0.5 text-callout", over ? "font-semibold text-negative" : "text-ink-2")}>{describeMonthLine(line, (m) => fmt(m, { whole: true }))}</p>

          <MonthLine className="mt-4" line={line} format={(m) => fmt(m, { whole: true })} />
        </>
      )}

      <p className="mt-3 text-caption text-ink-3">{source}</p>
      <Link
        href={line.source === "budgets" ? "/budgets/" : "/safe-to-spend/"}
        className="press mt-2 inline-flex min-h-11 items-center gap-1 rounded-xl text-callout font-semibold text-brand"
      >
        {line.source === "budgets" ? "Budgets" : "How Safe to Spend works"}
        <ChevronRight className="size-4" />
      </Link>
    </Card>
  );
}
