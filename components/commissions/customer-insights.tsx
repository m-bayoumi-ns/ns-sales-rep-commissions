"use client";

import { AlertTriangleIcon, CalendarClockIcon, ChevronDownIcon, InfoIcon, Loader2Icon, PackageIcon, RefreshCwIcon, SaveIcon, SearchIcon, TrendingDownIcon, UsersIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import type { Locale } from "@/i18n/routing";
import { type CollectionsInsight, loadCollectionsInsight, loadSalesInsight, type SalesInsight, saveCustomerNote } from "@/lib/commissions/customer-actions";
import { type CollectionCustomer, type CustomerNote, NOTE_REASONS, type ProductPick, type SalesCustomer } from "@/lib/commissions/customer-insights";
import { formatCurrency, formatDay, formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

const fieldClass =
  "h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 dark:bg-input/30";

function HowItWorks({ points }: { points: string[] }) {
  const t = useTranslations("insights");
  return (
    <details className="rounded-2xl border bg-muted/40 px-4 py-3 text-xs text-muted-foreground">
      <summary className="flex cursor-pointer items-center gap-2 font-semibold text-foreground">
        <InfoIcon aria-hidden className="size-4 text-primary" />
        {t("how")}
      </summary>
      <ul className="mt-2 list-disc space-y-1 ps-5 leading-relaxed">
        {points.map((point) => (
          <li key={point}>{point}</li>
        ))}
      </ul>
    </details>
  );
}

function Loading({ label }: { label: string }) {
  return (
    <p className="flex items-center justify-center gap-2 rounded-2xl border border-dashed py-8 text-sm text-muted-foreground">
      <Loader2Icon aria-hidden className="size-4 animate-spin" />
      {label}
    </p>
  );
}

// ---------------------------------------------------------------- collections
const LEVEL_TONE: Record<CollectionCustomer["level"], string> = {
  urgent: "bg-destructive/10 text-destructive",
  follow: "bg-warning-soft text-warning",
  notDue: "bg-success-soft text-success",
};

/** "They owe today", customer by customer: what each owes, how late, the order to collect in, and the seller's notes. */
export function CollectionCustomers({ repKey, debtToday }: { repKey: string; debtToday: React.ReactNode }) {
  const t = useTranslations("insights");
  const locale = useLocale() as Locale;
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<CollectionsInsight | null>(null);
  const [loading, startLoading] = useTransition();
  const [filter, setFilter] = useState<"overdue" | "urgent" | "all">("overdue");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);

  const load = () => startLoading(async () => setData(await loadCollectionsInsight(repKey)));
  useEffect(() => {
    if (open && data == null) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const customers = useMemo(() => (data?.ok ? data.customers : []), [data]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return customers.filter((row) => (filter === "all" ? true : filter === "urgent" ? row.level === "urgent" : row.overdue > 0) && (!q || row.name.toLowerCase().includes(q)));
  }, [customers, filter, query]);
  const totals = useMemo(
    () => ({
      owed: customers.reduce((sum, row) => sum + row.owed, 0),
      overdue: customers.reduce((sum, row) => sum + row.overdue, 0),
      urgent: customers.filter((row) => row.level === "urgent").length,
      late: customers.filter((row) => row.overdue > 0).length,
    }),
    [customers],
  );
  const updateNote = (partnerId: number, note: CustomerNote | null) =>
    setData((current) => (current?.ok ? { ...current, customers: current.customers.map((row) => (row.partnerId === partnerId ? { ...row, note } : row)) } : current));

  return (
    <section className="flex flex-col gap-2">
      <h3 className="px-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("customersOwe")}</h3>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-3.5 text-start transition-colors hover:bg-accent/40"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
          <UsersIcon aria-hidden className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-medium">{t("debtToday")}</span>
          <span className="text-xs text-muted-foreground">{open ? t("hideList") : t("openList")}</span>
        </span>
        <span className="text-sm font-semibold tabular-nums">{debtToday}</span>
        <ChevronDownIcon aria-hidden className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open ? (
        <div className="flex flex-col gap-3">
          {loading && !data ? <Loading label={t("loadingDebts")} /> : null}
          {data && !data.ok ? <p className="rounded-2xl border border-dashed py-6 text-center text-sm text-muted-foreground">{t("failed")}</p> : null}
          {data?.ok ? (
            <>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Stat label={t("owedTotal")} value={formatNumber(Math.round(totals.owed))} />
                <Stat label={t("overdueTotal")} value={formatNumber(Math.round(totals.overdue))} tone="bad" />
                <Stat label={t("lateCustomers")} value={formatNumber(totals.late)} />
                <Stat label={t("urgentCustomers")} value={formatNumber(totals.urgent)} tone="bad" />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div role="tablist" className="flex gap-1 rounded-xl bg-muted p-1">
                  {(["overdue", "urgent", "all"] as const).map((key) => (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={filter === key}
                      onClick={() => setFilter(key)}
                      className={cn("rounded-lg px-3 py-1.5 text-xs font-semibold", filter === key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                    >
                      {t(`filter.${key}`)}
                    </button>
                  ))}
                </div>
                <label className="relative min-w-40 flex-1">
                  <span className="sr-only">{t("searchCustomer")}</span>
                  <SearchIcon aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("searchCustomer")} className="h-9 w-full rounded-full border border-input bg-card ps-9 pe-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30" />
                </label>
                <button type="button" onClick={load} disabled={loading} title={t("refresh")} className="flex size-9 items-center justify-center rounded-full border text-muted-foreground hover:text-foreground disabled:opacity-50">
                  <RefreshCwIcon aria-hidden className={cn("size-4", loading && "animate-spin")} />
                </button>
              </div>
              {shown.length === 0 ? (
                <p className="rounded-2xl border border-dashed py-6 text-center text-sm text-muted-foreground">{t("noneHere")}</p>
              ) : (
                <ol className="divide-y overflow-hidden rounded-2xl border bg-card">
                  {shown.map((row, index) => (
                    <CollectionRow
                      key={row.partnerId}
                      row={row}
                      rank={index + 1}
                      locale={locale}
                      open={openId === row.partnerId}
                      onToggle={() => setOpenId((current) => (current === row.partnerId ? null : row.partnerId))}
                      repKey={repKey}
                      onNote={(note) => updateNote(row.partnerId, note)}
                    />
                  ))}
                </ol>
              )}
              <HowItWorks points={[t("howCollect1"), t("howCollect2"), t("howCollect3"), t("howCollect4"), t("howCollect5")]} />
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "bad" }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-2xl border bg-card px-3 py-2.5">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <span dir="ltr" className={cn("text-start text-base font-bold tabular-nums rtl:text-end", tone === "bad" && "text-destructive")}>
        {value}
      </span>
    </div>
  );
}

function AgingBar({ row }: { row: CollectionCustomer }) {
  const parts = [
    { value: row.aging.notDue, className: "bg-success/70" },
    { value: row.aging.d30, className: "bg-amber-300" },
    { value: row.aging.d60, className: "bg-amber-500" },
    { value: row.aging.d90, className: "bg-orange-600" },
    { value: row.aging.over90, className: "bg-destructive" },
  ];
  const total = parts.reduce((sum, part) => sum + part.value, 0) || 1;
  return (
    <span className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
      {parts.map((part, index) => (part.value > 0 ? <span key={index} className={part.className} style={{ width: `${(part.value / total) * 100}%` }} /> : null))}
    </span>
  );
}

function CollectionRow({
  row,
  rank,
  locale,
  open,
  onToggle,
  repKey,
  onNote,
}: {
  row: CollectionCustomer;
  rank: number;
  locale: Locale;
  open: boolean;
  onToggle: () => void;
  repKey: string;
  onNote: (note: CustomerNote | null) => void;
}) {
  const t = useTranslations("insights");
  return (
    <li>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3 text-start hover:bg-accent/30">
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-bold text-muted-foreground">{rank}</span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <bdi className="truncate text-sm font-semibold">{row.name}</bdi>
            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", LEVEL_TONE[row.level])}>{t(`level.${row.level}`)}</span>
            {row.brokenPromise ? <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive">{t("brokenPromise")}</span> : null}
            {row.note?.promiseDate && !row.brokenPromise ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[10px] font-semibold text-accent-foreground">
                <CalendarClockIcon aria-hidden className="size-3" />
                {t("promised", { date: formatDay(row.note.promiseDate, locale) })}
              </span>
            ) : null}
          </span>
          <AgingBar row={row} />
          <span className="text-[11px] text-muted-foreground">
            {row.overdue > 0 ? t("lateSince", { days: row.oldestOverdueDays }) : t("nothingLate")}
            {" · "}
            {row.lastReceipt ? t("lastPaid", { date: formatDay(row.lastReceipt.date, locale), amount: formatNumber(Math.round(row.lastReceipt.amount)) }) : t("noPaymentYear")}
          </span>
          {row.note?.reason || row.note?.note ? (
            <span className="truncate text-[11px] text-foreground/80">
              {row.note.reason ? `${t(`reason.${row.note.reason}`)}${row.note.note ? " — " : ""}` : ""}
              {row.note.note}
            </span>
          ) : null}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <span dir="ltr" className="text-sm font-bold tabular-nums">
            {formatNumber(Math.round(row.owed))}
          </span>
          {row.overdue > 0 ? (
            <span dir="ltr" className="text-[11px] font-semibold text-destructive tabular-nums">
              {t("overdueShort", { amount: formatNumber(Math.round(row.overdue)) })}
            </span>
          ) : null}
        </span>
      </button>
      {open ? (
        <div className="flex flex-col gap-3 border-t bg-muted/30 px-4 py-3">
          <dl className="flex max-w-sm flex-col gap-1.5 text-xs">
            {(
              [
                ["notDue", row.aging.notDue],
                ["d30", row.aging.d30],
                ["d60", row.aging.d60],
                ["d90", row.aging.d90],
                ["over90", row.aging.over90],
                ["received90", row.received90],
              ] as const
            ).map(([key, value]) => (
              <div key={key} className="flex justify-between gap-2">
                <dt className="text-muted-foreground">{t(`aging.${key}`)}</dt>
                <dd dir="ltr" className="font-semibold tabular-nums">
                  {formatNumber(Math.round(value))}
                </dd>
              </div>
            ))}
          </dl>
          <NoteEditor repKey={repKey} partnerId={row.partnerId} note={row.note} onSaved={onNote} />
        </div>
      ) : null}
    </li>
  );
}

function NoteEditor({ repKey, partnerId, note, onSaved }: { repKey: string; partnerId: number; note: CustomerNote | null; onSaved: (note: CustomerNote | null) => void }) {
  const t = useTranslations("insights");
  const locale = useLocale() as Locale;
  const [reason, setReason] = useState<string>(note?.reason ?? "");
  const [promiseDate, setPromiseDate] = useState(note?.promiseDate ?? "");
  const [text, setText] = useState(note?.note ?? "");
  const [saving, startSaving] = useTransition();
  const save = () =>
    startSaving(async () => {
      const result = await saveCustomerNote(repKey, partnerId, { reason: reason || null, note: text, promiseDate: promiseDate || null });
      if (result.ok) {
        onSaved(result.note ?? null);
        toast.success(t("noteSaved"));
      } else toast.error(t("failed"));
    });
  return (
    <div className="flex flex-col gap-2 rounded-xl border bg-card p-3">
      <span className="text-xs font-semibold">{t("noteTitle")}</span>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
          {t("reasonLabel")}
          <select value={reason} onChange={(event) => setReason(event.target.value)} className={fieldClass}>
            <option value="">—</option>
            {NOTE_REASONS.map((key) => (
              <option key={key} value={key}>
                {t(`reason.${key}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
          {t("promiseLabel")}
          <input type="date" value={promiseDate} onChange={(event) => setPromiseDate(event.target.value)} className={fieldClass} />
        </label>
      </div>
      <label className="flex flex-col gap-1 text-[11px] text-muted-foreground">
        {t("commentLabel")}
        <textarea value={text} onChange={(event) => setText(event.target.value.slice(0, 500))} rows={2} placeholder={t("commentPlaceholder")} className={cn(fieldClass, "h-auto py-2")} />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] text-muted-foreground">{note ? t("noteBy", { who: note.updatedBy ?? "—", date: formatDay(note.updatedAt.slice(0, 10), locale) }) : null}</span>
        <button type="button" onClick={save} disabled={saving} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50">
          {saving ? <Loader2Icon aria-hidden className="size-3.5 animate-spin" /> : <SaveIcon aria-hidden className="size-3.5" />}
          {t("saveNote")}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- sales
/** Customers worth a visit: silent, late for their usual cycle, or down on last year — with what to offer. */
export function SalesOpportunities({ repKey }: { repKey: string }) {
  const t = useTranslations("insights");
  const locale = useLocale() as Locale;
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<SalesInsight | null>(null);
  const [loading, startLoading] = useTransition();
  const [openId, setOpenId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const load = () => startLoading(async () => setData(await loadSalesInsight(repKey)));
  useEffect(() => {
    if (open && data == null) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const rows = data?.ok ? data.opportunities.filter((row) => !query.trim() || row.name.toLowerCase().includes(query.trim().toLowerCase())) : [];

  return (
    <section className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 px-4 py-3.5 text-start transition-colors hover:bg-primary/10"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <TrendingDownIcon aria-hidden className="size-4" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-semibold">{t("salesTitle")}</span>
          <span className="text-xs text-muted-foreground">{t("salesSub")}</span>
        </span>
        <ChevronDownIcon aria-hidden className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="flex flex-col gap-3">
          {loading && !data ? <Loading label={t("loadingSales")} /> : null}
          {data && !data.ok ? <p className="rounded-2xl border border-dashed py-6 text-center text-sm text-muted-foreground">{t("failed")}</p> : null}
          {data?.ok ? (
            <>
              <div className="grid grid-cols-3 gap-2">
                <Stat label={t("customers24")} value={formatNumber(data.customers)} />
                <Stat label={t("regulars")} value={formatNumber(data.regulars)} />
                <Stat label={t("opportunities")} value={formatNumber(data.opportunities.length)} />
              </div>
              <div className="flex items-center gap-2">
                <label className="relative flex-1">
                  <span className="sr-only">{t("searchCustomer")}</span>
                  <SearchIcon aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("searchCustomer")} className="h-9 w-full rounded-full border border-input bg-card ps-9 pe-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30" />
                </label>
                <button type="button" onClick={load} disabled={loading} title={t("refresh")} className="flex size-9 items-center justify-center rounded-full border text-muted-foreground hover:text-foreground disabled:opacity-50">
                  <RefreshCwIcon aria-hidden className={cn("size-4", loading && "animate-spin")} />
                </button>
              </div>
              {rows.length === 0 ? (
                <p className="rounded-2xl border border-dashed py-6 text-center text-sm text-muted-foreground">{t("noOpportunities")}</p>
              ) : (
                <ol className="divide-y overflow-hidden rounded-2xl border bg-card">
                  {rows.map((row, index) => (
                    <SalesRow key={row.partnerId} row={row} rank={index + 1} locale={locale} open={openId === row.partnerId} onToggle={() => setOpenId((current) => (current === row.partnerId ? null : row.partnerId))} />
                  ))}
                </ol>
              )}
              <HowItWorks points={[t("howSales1"), t("howSales2"), t("howSales3"), t("howSales4"), t("howSales5"), t("howSales6")]} />
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function SalesRow({ row, rank, locale, open, onToggle }: { row: SalesCustomer; rank: number; locale: Locale; open: boolean; onToggle: () => void }) {
  const t = useTranslations("insights");
  return (
    <li>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3 text-start hover:bg-accent/30">
        <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-xs font-bold text-muted-foreground">{rank}</span>
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="flex flex-wrap items-center gap-1.5">
            <bdi className="truncate text-sm font-semibold">{row.name}</bdi>
            {row.regular ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">{t("regular")}</span> : null}
            {row.signals.map((signal) => (
              <span key={signal} className="rounded-full bg-warning-soft px-2 py-0.5 text-[10px] font-bold text-warning">
                {signal === "yearlyDrop" ? t("signal.yearlyDrop", { pct: formatNumber(Math.abs(Math.round(row.change ?? 0))) }) : signal === "silent" ? t("signal.silent", { days: row.daysSince }) : t("signal.lateForCycle")}
              </span>
            ))}
            {row.collectFirst ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive">
                <AlertTriangleIcon aria-hidden className="size-3" />
                {t("collectFirst")}
              </span>
            ) : null}
          </span>
          <span className="text-[11px] text-muted-foreground">
            {t("lastBought", { date: formatDay(row.lastPurchase, locale), days: row.daysSince })}
            {row.cycleDays ? ` · ${t("cycle", { days: row.cycleDays })}` : ""}
            {` · ${t("activeMonths", { count: row.activeMonths12 })}`}
          </span>
          <span className="text-[11px] text-muted-foreground">
            {t("yearCompare", { months: row.months, now: formatNumber(Math.round(row.thisYear)), before: formatNumber(Math.round(row.lastYear)) })}
          </span>
          <span className="text-[11px] text-muted-foreground">
            {t("monthlyAvg", { now: formatNumber(Math.round(row.avgThisYear)), before: formatNumber(Math.round(row.avgLastYear)) })}
          </span>
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="text-[10px] text-muted-foreground">{t("toWin")}</span>
          <span dir="ltr" className="text-sm font-bold text-primary tabular-nums">
            {formatNumber(Math.round(row.value))}
          </span>
        </span>
      </button>
      {open ? (
        <div className="grid gap-3 border-t bg-muted/30 px-4 py-3 sm:grid-cols-2">
          <ProductList title={t("topProducts")} empty={t("noTopProducts")} items={row.topProducts} locale={locale} />
          <ProductList title={t("stoppedProducts")} empty={t("noStopped")} items={row.stoppedProducts} locale={locale} warn />
        </div>
      ) : null}
    </li>
  );
}

function ProductList({ title, empty, items, locale, warn }: { title: string; empty: string; items: ProductPick[]; locale: Locale; warn?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border bg-card p-3">
      <span className={cn("text-xs font-semibold", warn && "text-warning")}>{title}</span>
      {items.length === 0 ? (
        <span className="text-[11px] text-muted-foreground">{empty}</span>
      ) : (
        <ul className="flex flex-col gap-1">
          {items.map((item) => (
            <li key={item.templateId} className="flex items-center gap-2 text-xs">
              <PackageIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              <bdi className="min-w-0 flex-1 truncate">
                {item.name}
                {item.code ? <span className="text-muted-foreground"> · {item.code}</span> : null}
              </bdi>
              <span dir="ltr" className="shrink-0 font-semibold tabular-nums">
                {formatCurrency(Math.round(item.amount), locale)}
              </span>
              <span dir="ltr" className="w-11 shrink-0 text-end text-[10px] text-muted-foreground tabular-nums">
                {formatNumber(Math.round(item.share))}%
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
