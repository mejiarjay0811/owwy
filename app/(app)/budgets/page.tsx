"use client";

import { Copy, Info, Pause, Pencil, Play, Plus, Trash } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { MonthSwitcher, Page, PageHeader } from "@/components/layout/page";
import { Button, IconButton } from "@/components/ui/button";
import { Badge, Card, EmptyState, Glyph, IconTile, Money, ProgressBar, ProgressRing } from "@/components/ui/display";
import { AmountInput, Field, Segmented, TextInput } from "@/components/ui/form";
import { Sheet } from "@/components/ui/sheet";
import { useFinance } from "@/hooks/use-finance";
import { addMonthKey, formatMonth, monthName } from "@/lib/dates";
import { budgetModeOf, computeBudgetProgress, computeBudgetTotals, splitByPeriod, type BudgetProgress } from "@/lib/finance/budgets";
import { cutoffOf, periodDates, periodDays, periodName, periodRange } from "@/lib/finance/cutoff";
import { budgetStatusText, budgetTone } from "@/lib/finance/labels";
import { summarizeMonth } from "@/lib/finance/summary";
import { minorFactor, minorToInput, parseAmount } from "@/lib/money";
import { copyBudgetsFromPreviousMonth, deleteBudget, restoreBudget, setBudgetPaused, setCategoryBudget } from "@/lib/storage/repositories/budgets";
import { cn } from "@/lib/utils/cn";
import { toast } from "@/stores/ui";
import type { BudgetPeriod, Category, ID, MonthKey } from "@/types/models";

export default function BudgetsPage() {
  return (
    <Suspense>
      <BudgetsScreen />
    </Suspense>
  );
}

function BudgetsScreen() {
  const { state, baseData: data, today } = useFinance();
  const params = useSearchParams();
  const [month, setMonth] = useState<MonthKey>(state.month);
  const [editing, setEditing] = useState<{ categoryId?: ID } | null>(() => (params.get("new") ? {} : null));

  const summary = useMemo(() => summarizeMonth(data.transactions, data.accounts, data.goals, month), [data, month]);
  const progress = useMemo(
    () => computeBudgetProgress(data.budgets, state.categories, { month: summary.byCategory, ...summary.byCategoryCutoff }, month, today),
    [data.budgets, state.categories, summary, month, today],
  );

  // Opens on the cut-off you're in, because that's the money you actually
  // have in hand. The month as a whole is one tap away.
  const hasCutoffBudgets = progress.some((p) => p.budget.period !== "month");
  const [period, setPeriod] = useState<BudgetPeriod>(() => cutoffOf(today));
  const view = hasCutoffBudgets ? period : "month";
  const { shown, monthly } = splitByPeriod(progress, view, month, today);

  const totals = computeBudgetTotals(shown);
  const previousMonth = addMonthKey(month, -1);
  const previousCount = new Set(data.budgets.filter((b) => b.month === previousMonth).map((b) => b.categoryId)).size;
  const missingFromPrevious = new Set(
    data.budgets.filter((b) => b.month === previousMonth && !progress.some((p) => p.budget.categoryId === b.categoryId)).map((b) => b.categoryId),
  ).size;

  // Spending without a budget is measured over whatever stretch is on screen,
  // so the figures beside it are comparable.
  const spendingInView = view === "month" ? summary.byCategory : summary.byCategoryCutoff[view];
  const unbudgeted = [...spendingInView.entries()]
    .filter(([id, amount]) => amount > 0 && !progress.some((p) => p.budget.categoryId === id))
    .map(([id, amount]) => ({ category: state.categoriesById.get(id), amount }))
    .filter((u): u is { category: Category; amount: number } => Boolean(u.category))
    .sort((a, b) => b.amount - a.amount);

  const copy = async () => {
    const count = await copyBudgetsFromPreviousMonth(month);
    toast.success(count ? `Copied ${count} budget${count > 1 ? "s" : ""} from ${monthName(previousMonth)}` : "Everything was already budgeted");
  };

  // Which day of the stretch on screen, not of the month: on the 20th you are
  // 5 days into the second cut-off, not 20 days into it. A cut-off you are
  // not in has no "day N" to count, so it says when it ran instead.
  const range = periodRange(month, view);
  const isCurrent = month === state.month;
  const inPeriod = today >= range.from && today <= range.to;
  const day = isCurrent && inPeriod ? Number(today.slice(8, 10)) - Number(range.from.slice(8, 10)) + 1 : null;
  const finished = isCurrent && today > range.to;

  return (
    <Page>
      <PageHeader
        title="Budgets"
        back="/more/"
        subtitle="Set a limit for each category. Owwy tells you early when one is running hot."
        actions={
          <Button size="sm" onClick={() => setEditing({})}>
            <Plus />
            Budget
          </Button>
        }
      />

      <div className="mb-4 flex justify-center lg:justify-start">
        <MonthSwitcher label={formatMonth(month)} onPrevious={() => setMonth(addMonthKey(month, -1))} onNext={() => setMonth(addMonthKey(month, 1))} nextDisabled={month > state.month} />
      </div>

      {hasCutoffBudgets ? (
        <Segmented
          className="mb-4 max-w-md"
          label="Which part of the month to show"
          value={view}
          onChange={setPeriod}
          options={[
            { value: "first", label: periodName("first") },
            { value: "second", label: periodName("second") },
            { value: "month", label: "Month" },
          ]}
        />
      ) : null}

      {shown.length === 0 && monthly.length === 0 ? (
        <Card className="mb-6">
          <EmptyState
            mood="thinking"
            title={`No budgets for ${monthName(month)}`}
            description={previousCount ? `You had ${previousCount} budgets in ${monthName(previousMonth)}. Bring them over in one tap.` : "Start with the category where money disappears fastest — often food or shopping."}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                {previousCount ? (
                  <Button onClick={copy}>
                    <Copy />
                    Copy from {monthName(previousMonth)}
                  </Button>
                ) : null}
                <Button variant={previousCount ? "secondary" : "primary"} onClick={() => setEditing({})}>
                  <Plus />
                  Create a budget
                </Button>
              </div>
            }
          />
        </Card>
      ) : (
        <>
          <Card className="mb-5 flex items-center gap-5 p-5">
            <ProgressRing
              value={totals.budgeted ? (totals.spent / totals.budgeted) * 100 : 0}
              size={92}
              stroke={9}
              color={totals.spent > totals.budgeted ? "var(--negative)" : "var(--brand)"}
              label={`${Math.round(totals.budgeted ? (totals.spent / totals.budgeted) * 100 : 0)}% of total budget used`}
            >
              <span className="text-title-3 font-extrabold">{Math.round(totals.budgeted ? (totals.spent / totals.budgeted) * 100 : 0)}%</span>
            </ProgressRing>
            <div className="min-w-0 flex-1">
              <p className="text-caption font-semibold text-ink-3">
                {totals.remaining >= 0 ? "Left to spend" : "Over budget"}
                {hasCutoffBudgets ? <span className="font-normal"> · {periodDates(month, view)}</span> : null}
              </p>
              <p className={cn("text-title-1 font-extrabold tracking-tight", totals.remaining < 0 && "text-negative")}>
                <Money value={Math.abs(totals.remaining)} />
              </p>
              <p className="text-callout text-ink-2">
                <Money value={totals.spent} /> of <Money value={totals.budgeted} /> budgeted
              </p>
              {day || finished ? (
                <p className="mt-1 text-caption text-ink-3">
                  {day ? `Day ${day} of ${periodDays(month, view)}` : `${periodDates(month, view)} · finished`}
                  {totals.overCount ? ` · ${totals.overCount} over budget` : ""}
                </p>
              ) : null}
            </div>
          </Card>

          {missingFromPrevious > 0 && isCurrent ? (
            <button type="button" onClick={copy} className="press mb-4 flex w-full items-center gap-2 rounded-2xl border border-dashed border-line-strong px-4 py-3 text-left text-callout font-semibold text-ink-2 hover:border-brand hover:text-brand">
              <Copy className="size-4" aria-hidden />
              Copy {missingFromPrevious} more from {monthName(previousMonth)}
            </button>
          ) : null}

          <ul data-list="budgets" className="grid gap-3 lg:grid-cols-2">
            {shown.map((p) => (
              <BudgetRow key={p.budget.id} month={month} progress={p} onEdit={() => setEditing({ categoryId: p.budget.categoryId })} />
            ))}
          </ul>

          {/* Budgets set for the whole month don't belong to either cut-off,
              so they sit apart rather than being counted into one of them. */}
          {monthly.length ? (
            <section className="mt-6" aria-labelledby="whole-month">
              <h2 id="whole-month" className="mb-2 text-callout font-semibold text-ink-3">
                Set for the whole month
              </h2>
              <ul data-list="monthly" className="grid gap-3 lg:grid-cols-2">
                {monthly.map((p) => (
                  <BudgetRow key={p.budget.id} month={month} progress={p} onEdit={() => setEditing({ categoryId: p.budget.categoryId })} />
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}

      {unbudgeted.length ? (
        <section className="mt-8" aria-labelledby="unbudgeted">
          <h2 id="unbudgeted" className="mb-2 text-title-3 font-bold">
            Spending without a budget
          </h2>
          <Card className="divide-y divide-line/60">
            {unbudgeted.map(({ category, amount }) => (
              <div key={category.id} className="flex items-center gap-3 px-4 py-3">
                <IconTile name={category.emoji} color={category.color} size="sm" />
                <span className="flex-1 font-semibold">{category.name}</span>
                <Money value={amount} className="font-bold" />
                <Button size="sm" variant="secondary" onClick={() => setEditing({ categoryId: category.id })}>
                  Set
                </Button>
              </div>
            ))}
          </Card>
        </section>
      ) : null}

      <BudgetSheet month={month} target={editing} onClose={() => setEditing(null)} />
    </Page>
  );
}

function BudgetRow({ month, progress: p, onEdit }: { month: MonthKey; progress: BudgetProgress; onEdit: () => void }) {
  const { fmt, currency } = useFinance();
  // A projection is an estimate; centavos on it are false precision, and they
  // made the sentence read as a measurement rather than a guess.
  const unit = minorFactor(currency);
  const projected = Math.round(p.projected / unit) * unit;
  const endsOn = Number(periodRange(month, p.budget.period).to.slice(8, 10));
  const categoryName = p.category?.name ?? "Deleted category";
  // A custom label is the whole point of naming a catch-all, so it leads;
  // the category stays visible underneath so the grouping is still clear.
  const name = p.budget.label || categoryName;

  const remove = async () => {
    const removed = await deleteBudget(p.budget.id);
    if (removed) toast.show(`${name} budget removed`, { action: { label: "Undo", onClick: () => restoreBudget(removed) } });
  };

  return (
    // min-w-0: a grid item keeps its own min-content width unless told
    // otherwise, and this row's was wider than a 320px screen.
    <Card as="li" className={cn("min-w-0 p-4", p.budget.paused && "opacity-70")}>
      <div className="flex items-center gap-3">
        <IconTile name={p.category?.emoji ?? "other"} color={p.category?.color} />
        <button type="button" onClick={onEdit} className="min-w-0 flex-1 text-left">
          <span className="block truncate font-bold">{name}</span>
          {p.budget.label ? <span className="block truncate text-caption text-ink-3">in {categoryName}</span> : null}
          {p.parts ? (
            <span className="block truncate text-caption text-ink-3">
              {p.parts.map((part) => fmt(part.budget.amount)).join(" + ")} per cut-off
            </span>
          ) : null}
          <span className="block truncate text-callout text-ink-2">
            <Money value={p.spent} className="font-semibold text-ink" /> of <Money value={p.budget.amount} />
          </span>
        </button>
        {/* A phone can't fit the badge as well as the name, the amount and
            the controls without the figures wrapping mid-sentence — and the
            bar's colour and the line under it already say the same thing. */}
        <span className="max-[429px]:hidden">
          {p.budget.paused ? <Badge>Paused</Badge> : p.status === "over" ? <Badge tone="negative">Over</Badge> : p.status === "near" ? <Badge tone="warning">Almost</Badge> : null}
        </span>
        <div className="flex shrink-0 gap-2">
          <IconButton size="sm" label={p.budget.paused ? `Resume ${name} budget` : `Pause ${name} budget`} onClick={() => setBudgetPaused(p.budget.id, !p.budget.paused)}>
            {p.budget.paused ? <Play /> : <Pause />}
          </IconButton>
          <IconButton size="sm" label={`Edit ${name} budget`} onClick={onEdit} className="max-sm:hidden">
            <Pencil />
          </IconButton>
          <IconButton size="sm" label={`Delete ${name} budget`} onClick={remove}>
            <Trash />
          </IconButton>
        </div>
      </div>
      <ProgressBar className="mt-3" height="h-2.5" value={p.percent} tone={p.budget.paused ? "brand" : budgetTone(p.status)} marker={p.elapsed} label={`${name}: ${Math.round(p.percent)}% used`} />
      <p className={cn("mt-2 text-callout", p.status === "over" && !p.budget.paused ? "text-negative" : "text-ink-3")}>
        {p.status === "over" && !p.budget.paused
          ? `You've used ${Math.round(p.percent)}% of your ${name.toLowerCase()} budget. That's ${fmt(-p.remaining)} less available for other categories.`
          : p.remaining > 0 && !p.budget.paused && p.elapsed < 100 && p.projected > p.budget.amount
            ? `${fmt(p.remaining)} left. At this pace you'd reach ${fmt(projected)} by the ${endsOn}${ordinal(endsOn)}.`
            : p.remaining >= 0
              ? `${fmt(p.remaining)} left · ${budgetStatusText(p)}`
              : budgetStatusText(p)}
      </p>
    </Card>
  );
}

function BudgetSheet({ month, target, onClose }: { month: MonthKey; target: { categoryId?: ID } | null; onClose: () => void }) {
  return (
    <Sheet open={Boolean(target)} onOpenChange={(o) => !o && onClose()} title={target?.categoryId ? "Budget" : "New budget"} description={`For ${formatMonth(month)}`}>
      {target ? <BudgetForm month={month} initialCategory={target.categoryId} onDone={onClose} /> : null}
    </Sheet>
  );
}

function BudgetForm({ month, initialCategory, onDone }: { month: MonthKey; initialCategory?: ID; onDone: () => void }) {
  const { state, baseData: data, currency, fmt } = useFinance();
  const budgetsFor = (id?: ID) => data.budgets.filter((b) => b.month === month && b.categoryId === id);
  const existing = (id?: ID) => budgetsFor(id)[0];
  const amountOf = (id: ID | undefined, period: BudgetPeriod) => {
    const found = budgetsFor(id).find((b) => b.period === period);
    return found ? minorToInput(found.amount, currency) : "";
  };

  const [categoryId, setCategoryId] = useState<ID | undefined>(initialCategory);
  const [mode, setMode] = useState<"month" | "cutoff">(() => (budgetModeOf(data.budgets, initialCategory ?? "", month) === "cutoff" ? "cutoff" : "month"));
  const [amount, setAmount] = useState(() => amountOf(initialCategory, "month"));
  const [first, setFirst] = useState(() => amountOf(initialCategory, "first"));
  const [second, setSecond] = useState(() => amountOf(initialCategory, "second"));
  const [label, setLabel] = useState(() => existing(initialCategory)?.label ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const categoryName = categoryId ? (state.categoriesById.get(categoryId)?.name ?? "this") : "this";
  // Only a surprise if you came in to make a *new* one.
  const replacing = !initialCategory && categoryId ? existing(categoryId) : undefined;
  // Catch-alls are the ones worth naming; the prompt leans in for those.
  const isCatchAll = /^(other|misc|miscellaneous|general)$/i.test(categoryName);

  const history = useMemo(() => {
    if (!categoryId) return null;
    const months = [1, 2, 3].map((i) => summarizeMonth(data.transactions, data.accounts, data.goals, addMonthKey(month, -i)).byCategory.get(categoryId) ?? 0);
    const withData = months.filter((v) => v > 0);
    return { last: months[0], average: withData.length ? Math.round(withData.reduce((a, b) => a + b, 0) / withData.length) : 0 };
  }, [categoryId, data, month]);

  const categories = state.categories.filter((c) => c.kind === "expense" && !c.archived);
  const cutoffTotal = (parseAmount(first, currency) ?? 0) + (parseAmount(second, currency) ?? 0);

  const save = async () => {
    if (!categoryId) return setError("Choose a category.");
    const name = label.trim() || state.categoriesById.get(categoryId)?.name;
    const plan =
      mode === "month"
        ? { kind: "month" as const, amount: parseAmount(amount, currency) ?? 0 }
        : { kind: "cutoff" as const, first: parseAmount(first, currency) ?? 0, second: parseAmount(second, currency) ?? 0 };
    if (plan.kind === "month" && !plan.amount) return setError("Enter a budget amount.");
    if (plan.kind === "cutoff" && (!plan.first || !plan.second)) return setError("Enter an amount for both cut-offs.");

    setSaving(true);
    try {
      await setCategoryBudget(categoryId, month, plan, label);
      toast.success(
        plan.kind === "month"
          ? `${name} budget set to ${fmt(plan.amount)}`
          : `${name} budget set to ${fmt(plan.first)} and ${fmt(plan.second)} per cut-off`,
      );
      onDone();
    } catch (e) {
      toast.error(e);
    } finally {
      setSaving(false);
    }
  };

  // Suggestions round up to a friendly 100 units of the currency.
  const step = minorFactor(currency) * 100;
  const round = (v: number) => Math.ceil(v / step) * step;

  return (
    <div className="flex flex-col gap-5">
      <fieldset>
        <legend className="mb-2 text-callout font-semibold text-ink-2">Category</legend>
        <div className="grid grid-cols-4 gap-2">
          {categories.map((c) => {
            const has = existing(c.id);
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={categoryId === c.id}
                onClick={() => {
                  setCategoryId(c.id);
                  setMode(budgetModeOf(data.budgets, c.id, month) === "cutoff" ? "cutoff" : "month");
                  setAmount(amountOf(c.id, "month"));
                  setFirst(amountOf(c.id, "first"));
                  setSecond(amountOf(c.id, "second"));
                  setLabel(existing(c.id)?.label ?? "");
                  setError(null);
                }}
                className={cn(
                  "press relative flex min-h-[86px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-1 py-2 text-caption font-semibold transition-colors",
                  categoryId === c.id ? "border-brand bg-brand-soft text-brand-soft-ink" : "border-line/70 bg-surface text-ink-2",
                )}
              >
                <span
                  className={cn("flex size-11 items-center justify-center rounded-2xl text-[22px] leading-none transition-transform", categoryId === c.id && "scale-105")}
                  style={{ background: `color-mix(in srgb, ${c.color} ${categoryId === c.id ? 30 : 16}%, transparent)` }}
                  aria-hidden
                >
                  <Glyph name={c.emoji} className="size-[22px]" strokeWidth={2} />
                </span>
                <span className="w-full truncate text-center">{c.name}</span>
                {has ? (
                  <span className="absolute inset-x-1 top-1 rounded-full bg-brand/15 text-[9px] leading-[14px] font-bold tracking-wide text-brand-soft-ink uppercase" aria-label="Already budgeted">
                    Budgeted
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* Picking a category that already has a budget used to look exactly
          like creating a second one, and quietly replaced the first. There
          is only ever one budget per category per month, so the sheet says
          which one you're about to change. */}
      {replacing ? (
        <p className="-mt-2 flex items-start gap-2 rounded-2xl bg-accent-soft px-3.5 py-2.5 text-callout text-accent-soft-ink">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {replacing.label || categoryName} is already budgeted in {formatMonth(month)}
            {budgetModeOf(data.budgets, categoryId!, month) === "cutoff" ? ", per cut-off" : ` at ${fmt(replacing.amount)}`}. Saving changes it rather than adding a second one.
          </span>
        </p>
      ) : null}

      {/* Pay arrives twice a month here, so a limit often belongs to a
          cut-off rather than to the month — and the two cut-offs are rarely
          the same, because the month's deductions land on one of them. */}
      <fieldset>
        <legend className="mb-2 text-callout font-semibold text-ink-2">This budget covers</legend>
        <Segmented
          label="What this budget covers"
          value={mode}
          onChange={(m) => { setMode(m); setError(null); }}
          options={[
            { value: "month", label: "The whole month" },
            { value: "cutoff", label: "Each cut-off" },
          ]}
        />
      </fieldset>

      {mode === "month" ? (
        <Field label="Monthly limit" error={error}>
          {(props) => <AmountInput {...props} size="xl" value={amount} onValueChange={(v) => { setAmount(v); setError(null); }} currency={currency} />}
        </Field>
      ) : (
        <div className="flex flex-col gap-4">
          <Field label={`${periodName("first")} · ${periodDates(month, "first")}`} error={error}>
            {(props) => <AmountInput {...props} size="md" value={first} onValueChange={(v) => { setFirst(v); setError(null); }} currency={currency} />}
          </Field>
          <Field label={`${periodName("second")} · ${periodDates(month, "second")}`}>
            {(props) => <AmountInput {...props} size="md" value={second} onValueChange={(v) => { setSecond(v); setError(null); }} currency={currency} />}
          </Field>
          {first && !second ? (
            <Button variant="outline" size="sm" className="self-start" onClick={() => setSecond(first)}>
              Same as the first cut-off
            </Button>
          ) : null}
          {cutoffTotal > 0 ? (
            <p className="text-callout text-ink-3">
              {fmt(cutoffTotal)} for all of {formatMonth(month, false)}.
            </p>
          ) : null}
        </div>
      )}

      {/* A catch-all category tells you nothing a month later. Naming it is
          optional everywhere, and offered up front where it matters most. */}
      <Field
        label="What's it for? (optional)"
        hint={isCatchAll ? "“Other” on its own is hard to read back later — say what it covers." : undefined}
      >
        {(props) => (
          <TextInput
            {...props}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={isCatchAll ? "e.g. Pet supplies" : `e.g. ${categoryName} for the kids`}
            maxLength={40}
          />
        )}
      </Field>

      {history && (history.last > 0 || history.average > 0) ? (
        <div className="rounded-2xl bg-surface-2 p-4">
          <p className="text-callout text-ink-2">
            You spent <span className="font-bold text-ink">{fmt(history.last)}</span> on this last month
            {history.average ? (
              <>
                , and <span className="font-bold text-ink">{fmt(history.average)}</span> on average.
              </>
            ) : (
              "."
            )}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {[history.last, history.average].filter((v, i, arr) => v > 0 && arr.indexOf(v) === i).map((v) => (
              <Button key={v} size="sm" variant="outline" onClick={() => setAmount(minorToInput(round(v), currency))}>
                Use {fmt(round(v))}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      <Button size="xl" onClick={save} loading={saving}>
        {replacing ? "Update budget" : "Save budget"}
      </Button>
    </div>
  );
}

/** "st", "nd", "rd" or "th" for a day of the month. */
function ordinal(day: number): string {
  if (day % 100 >= 11 && day % 100 <= 13) return "th";
  return ["th", "st", "nd", "rd"][day % 10] ?? "th";
}
