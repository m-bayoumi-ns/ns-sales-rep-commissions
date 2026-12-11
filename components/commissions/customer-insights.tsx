"use client";

import { AlertTriangleIcon, CalendarClockIcon, ChevronDownIcon, InfoIcon, Loader2Icon, PackageIcon, RefreshCwIcon, SaveIcon, SearchIcon, TargetIcon, UsersIcon, WalletIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import type { Locale } from "@/i18n/routing";
import { type CollectionsInsight, loadCollectionsInsight, loadSalesInsight, type SalesInsight, saveCustomerNote } from "@/lib/commissions/customer-actions";
import { type CollectionCustomer, type CustomerNote, type InstalmentCustomer, NOTE_REASONS, type ProductPick, type SalesCustomer } from "@/lib/commissions/customer-insights";
import { PageLoader, usePageLoading } from "@/components/common/page-loader";
import { formatPercent } from "@/lib/format";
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

// ---------------------------------------------------------------- collections
const LEVEL_TONE: Record<CollectionCustomer["level"], string> = {
  urgent: "bg-destructive/10 text-destructive",
  follow: "bg-warning-soft text-warning",
  notDue: "bg-success-soft text-success",
};

const BROWN = "bg-gradient-to-br from-[#805a34] via-[#704a2a] to-[#54381f]";

/** A card of the Customers page: brown gradient face (white text, key figures); tap for the details below it. */
function BrownCard({
  icon,
  title,
  subtitle,
  open,
  onToggle,
  face,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  open: boolean;
  onToggle: () => void;
  face: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-3xl border bg-card shadow-sm">
      <button type="button" aria-expanded={open} onClick={onToggle} className={cn("relative isolate flex w-full flex-col gap-3 p-4 text-start text-white sm:p-5", BROWN)}>
        <span aria-hidden className="pointer-events-none absolute -end-16 -top-20 -z-10 size-52 rounded-full bg-amber-300/15 blur-3xl" />
        <span className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-white">{icon}</span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-base font-bold">{title}</span>
            <span className="truncate text-xs text-white/75">{subtitle}</span>
          </span>
          <ChevronDownIcon aria-hidden className={cn("size-5 shrink-0 text-white transition-transform", open && "rotate-180")} />
        </span>
        {face}
      </button>
      {open ? <div className="flex flex-col gap-3 border-t p-4">{children}</div> : null}
    </section>
  );
}

function BrownStat({ label, value }: { label: string; value: string }) {
  return (
    <span className="flex flex-col gap-0.5 rounded-2xl border border-white/20 bg-white/10 px-3 py-2">
      <span className="truncate text-[11px] text-white/75">{label}</span>
      <span dir="ltr" className="text-start text-base font-bold tabular-nums rtl:text-end">
        {value}
      </span>
    </span>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "bad" | "good" }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-2xl border bg-accent/50 px-3 py-2.5">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <span dir="ltr" className={cn("text-start text-base font-bold tabular-nums rtl:text-end", tone === "bad" && "text-destructive", tone === "good" && "text-success")}>
        {value}
      </span>
    </div>
  );
}

function SearchBox({ value, onChange, onRefresh, refreshing }: { value: string; onChange: (value: string) => void; onRefresh: () => void; refreshing: boolean }) {
  const t = useTranslations("insights");
  return (
    <div className="flex items-center gap-2">
      <label className="relative min-w-40 flex-1">
        <span className="sr-only">{t("searchCustomer")}</span>
        <SearchIcon aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={t("searchCustomer")} className="h-9 w-full rounded-full border border-input bg-card ps-9 pe-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30" />
      </label>
      <button type="button" onClick={onRefresh} disabled={refreshing} title={t("refresh")} className="flex size-9 items-center justify-center rounded-full border text-muted-foreground hover:text-foreground disabled:opacity-50">
        <RefreshCwIcon aria-hidden className={cn("size-4", refreshing && "animate-spin")} />
      </button>
    </div>
  );
}

/**
 * The Customers page ("العملاء"): customers you can sell to, customer debts (opening → added → collected), and the
 * follow-up of what they owe (over a year late, late, not due, instalments). Shows the app's loader until both load.
 */
export function CustomersPage({ repKey }: { repKey: string }) {
  const [collections, setCollections] = useState<CollectionsInsight | null>(null);
  const [sales, setSales] = useState<SalesInsight | null>(null);
  const [collectionsLoading, startCollections] = useTransition();
  const [salesLoading, startSales] = useTransition();
  const loadCollections = () => startCollections(async () => setCollections(await loadCollectionsInsight(repKey)));
  const loadSales = () => startSales(async () => setSales(await loadSalesInsight(repKey)));
  useEffect(() => {
    loadCollections();
    loadSales();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repKey]);
  const pending = collections == null || sales == null;
  usePageLoading(pending);
  if (pending) return <PageLoader />;
  return (
    <div className="flex flex-col gap-4">
      <SalesOpportunitiesCard data={sales} loading={salesLoading} onReload={loadSales} />
      <DebtsCard data={collections} />
      <FollowUpCard data={collections} loading={collectionsLoading} onReload={loadCollections} repKey={repKey} onData={setCollections} />
    </div>
  );
}

function DebtsCard({ data }: { data: CollectionsInsight }) {
  const t = useTranslations("insights");
  const tc = useTranslations("app2");
  const [open, setOpen] = useState(false);
  const debt = data.ok ? data.debt : null;
  const total = debt ? debt.opening + debt.added : null;
  const collected = debt?.collected ?? null;
  const debtToday = debt?.owedNow ?? null;
  const rate = total && total > 0 && collected != null ? (collected / total) * 100 : null;
  const sources = debt
    ? [
        { label: tc("payments"), amount: debt.sources.payment },
        { label: tc("cheques"), amount: debt.sources.cheque },
        { label: tc("treasury"), amount: debt.sources.manual },
        { label: tc("refunds"), amount: debt.sources.refund },
      ]
    : [];
  const line = (label: string, value: number | null, tone: string, sub?: string, bold?: boolean) => (
    <li className="flex items-center gap-3 py-2">
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", tone)} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={cn("text-sm", bold ? "font-bold" : "font-medium")}>{label}</span>
        {sub ? <span className="text-[11px] text-muted-foreground">{sub}</span> : null}
      </span>
      <span dir="ltr" className={cn("tabular-nums", bold ? "text-base font-bold" : "text-sm font-semibold")}>
        {value == null ? "—" : formatNumber(Math.round(value))}
      </span>
    </li>
  );
  return (
    <BrownCard
      icon={<WalletIcon aria-hidden className="size-5" />}
      title={t("debtsTitle")}
      subtitle={t("debtsSub")}
      open={open}
      onToggle={() => setOpen((value) => !value)}
      face={
        <span className="flex items-end justify-between gap-3">
          <span className="flex flex-col">
            <span className="text-[11px] text-white/75">{t("owedNow")}</span>
            <span dir="ltr" className="text-start text-3xl font-extrabold tabular-nums rtl:text-end">
              {debtToday == null ? "—" : formatNumber(Math.round(debtToday))}
            </span>
            <span className="text-[11px] text-white/75">{t("leftAfterCollections")}</span>
          </span>
          {rate != null ? (
            <span className="flex flex-col items-end gap-1">
              <span className="text-[11px] text-white/75">{t("collectedShort")}</span>
              <span dir="ltr" className="rounded-full bg-white/15 px-3 py-1 text-sm font-bold tabular-nums">
                {formatPercent(rate)}
              </span>
            </span>
          ) : null}
        </span>
      }
    >
      <ul className="flex flex-col divide-y">
        {line(t("openingDebt"), debt?.opening ?? null, "bg-primary", t("openingDebtSub"))}
        {line(t("addedDebt"), debt?.added ?? null, "bg-primary/60", t("addedDebtSub"))}
        {line(t("totalDebt"), total, "bg-warning", undefined, true)}
        {line(t("collected"), collected, "bg-success", undefined, true)}
      </ul>
      {sources.filter((source) => source.amount !== 0).length ? (
        <ul className="flex flex-col gap-1 ps-5 text-xs text-muted-foreground">
          {sources
            .filter((source) => source.amount !== 0)
            .map((source) => (
              <li key={source.label} className="flex justify-between gap-2">
                <span>• {source.label}</span>
                <span dir="ltr" className="tabular-nums">{formatNumber(Math.round(source.amount))}</span>
              </li>
            ))}
        </ul>
      ) : null}
      {rate != null ? (
        <div className="flex flex-col gap-2 rounded-2xl bg-success-soft px-4 py-3">
          <span className="flex items-center justify-between gap-2 text-sm font-semibold">
            {t("rateOfTotal")}
            <span dir="ltr" className="text-success tabular-nums">{formatPercent(rate)}</span>
          </span>
          <span className="h-2 overflow-hidden rounded-full bg-warning/20" dir="ltr">
            <span className="block h-full rounded-full bg-success" style={{ width: `${Math.min(100, Math.max(0, rate))}%` }} />
          </span>
        </div>
      ) : null}
      <ul className="flex flex-col divide-y">{line(t("owedNowLong"), debtToday, "bg-destructive", undefined, true)}</ul>
      {!data.ok || !debt ? <p className="text-center text-xs text-muted-foreground">{t("debtMovementFailed")}</p> : null}
    </BrownCard>
  );
}

type FollowGroup = "veryOld" | "late" | "notDue" | "instalments";

function FollowUpCard({ data, loading, onReload, repKey, onData }: { data: CollectionsInsight; loading: boolean; onReload: () => void; repKey: string; onData: (data: CollectionsInsight) => void }) {
  const t = useTranslations("insights");
  const locale = useLocale() as Locale;
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<FollowGroup>("veryOld");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const customers = useMemo(() => (data.ok ? data.customers : []), [data]);
  const instalments = data.ok ? data.instalments : [];
  const groups = useMemo(
    () => ({
      veryOld: customers.filter((row) => row.overdue > 0 && row.oldestOverdueDays > 365),
      late: customers.filter((row) => row.overdue > 0 && row.oldestOverdueDays <= 365),
      notDue: customers.filter((row) => row.overdue <= 0),
    }),
    [customers],
  );
  const q = query.trim().toLowerCase();
  const match = (name: string) => !q || name.toLowerCase().includes(q);
  const updateNote = (partnerId: number, note: CustomerNote | null) => {
    if (data.ok) onData({ ...data, customers: data.customers.map((row) => (row.partnerId === partnerId ? { ...row, note } : row)) });
  };
  const tone: Record<FollowGroup, string> = { veryOld: "bg-destructive text-white", late: "bg-warning text-white", notDue: "bg-success text-white", instalments: "bg-primary text-primary-foreground" };
  const counts: Record<FollowGroup, number> = { veryOld: groups.veryOld.length, late: groups.late.length, notDue: groups.notDue.length, instalments: instalments.length };
  const rows = group === "instalments" ? [] : groups[group].filter((row) => match(row.name));
  const instalmentRows = instalments.filter((row) => match(row.name));

  return (
    <BrownCard
      icon={<UsersIcon aria-hidden className="size-5" />}
      title={t("followTitle")}
      subtitle={t("followSub")}
      open={open}
      onToggle={() => setOpen((value) => !value)}
      face={
        data.ok ? (
          <span className="grid grid-cols-3 gap-2">
            <BrownStat label={t("lateCustomers")} value={formatNumber(groups.veryOld.length + groups.late.length)} />
            <BrownStat label={t("notDueCustomers")} value={formatNumber(groups.notDue.length)} />
            <BrownStat label={t("allDebtors")} value={formatNumber(customers.length)} />
          </span>
        ) : (
          <span className="text-xs text-white/80">{t("failed")}</span>
        )
      }
    >
      {data.ok ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            {(["veryOld", "late", "notDue", "instalments"] as FollowGroup[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setGroup(key);
                  setOpenId(null);
                }}
                className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold", group === key ? tone[key] : "bg-muted text-muted-foreground hover:text-foreground")}
              >
                {t(`group.${key}`)}
                <span dir="ltr" className="tabular-nums">{counts[key]}</span>
              </button>
            ))}
          </div>
          <SearchBox value={query} onChange={setQuery} onRefresh={onReload} refreshing={loading} />
          {group === "instalments" ? (
            instalmentRows.length === 0 ? (
              <p className="rounded-2xl border border-dashed py-6 text-center text-sm text-muted-foreground">{t("noInstalments")}</p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <Stat label={t("owedTotal")} value={formatNumber(Math.round(instalmentRows.reduce((sum, row) => sum + row.owed, 0)))} />
                  <Stat label={t("lateInstalments")} value={formatNumber(Math.round(instalmentRows.reduce((sum, row) => sum + row.lateAmount, 0)))} tone="bad" />
                </div>
                <ol className="divide-y overflow-hidden rounded-2xl border bg-card">
                  {instalmentRows.map((row) => (
                    <InstalmentRow key={row.partnerId} row={row} locale={locale} open={openId === row.partnerId} onToggle={() => setOpenId((current) => (current === row.partnerId ? null : row.partnerId))} />
                  ))}
                </ol>
              </>
            )
          ) : rows.length === 0 ? (
            <p className="rounded-2xl border border-dashed py-6 text-center text-sm text-muted-foreground">{t("noneHere")}</p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Stat label={t("owedTotal")} value={formatNumber(Math.round(rows.reduce((sum, row) => sum + row.owed, 0)))} />
                {group !== "notDue" ? <Stat label={t("overdueTotal")} value={formatNumber(Math.round(rows.reduce((sum, row) => sum + row.overdue, 0)))} tone="bad" /> : null}
              </div>
              <ol className="divide-y overflow-hidden rounded-2xl border bg-card">
                {rows.map((row, index) => (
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
            </>
          )}
          <HowItWorks points={[t("howCollect1"), t("howFollow2"), t("howCollect3"), t("howFollow4"), t("howCollect5")]} />
        </>
      ) : (
        <p className="rounded-2xl border border-dashed py-6 text-center text-sm text-muted-foreground">{t("failed")}</p>
      )}
    </BrownCard>
  );
}

function InstalmentRow({ row, locale, open, onToggle }: { row: InstalmentCustomer; locale: Locale; open: boolean; onToggle: () => void }) {
  const t = useTranslations("insights");
  const used = row.limitUsedPct ?? 0;
  return (
    <li>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full flex-col gap-1.5 px-4 py-3 text-start hover:bg-accent/30">
        <span className="flex items-start gap-3">
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <bdi className="truncate text-sm font-semibold">{row.name}</bdi>
            <span className="flex flex-wrap gap-1.5">
              {row.paymentTerm ? <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-primary">{row.paymentTerm}</span> : null}
              {row.lateInstalments > 0 ? (
                <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-bold text-destructive">{t("lateInstalmentsN", { count: row.lateInstalments })}</span>
              ) : (
                <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold text-success">{t("onSchedule")}</span>
              )}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end">
            <span className="text-[10px] text-muted-foreground">{t("owes")}</span>
            <span dir="ltr" className="text-sm font-bold text-primary tabular-nums">{formatNumber(Math.round(row.owed))}</span>
          </span>
        </span>
        {row.next ? <span className="text-[11px] text-muted-foreground">{t("nextInstalment", { date: formatDay(row.next.due, locale), amount: formatNumber(Math.round(row.next.amount)) })}</span> : null}
        {row.creditLimit != null ? (
          <span className="flex items-center gap-2">
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" dir="ltr">
              <span className={cn("block h-full rounded-full", used > 100 ? "bg-destructive" : used > 80 ? "bg-warning" : "bg-primary")} style={{ width: `${Math.min(100, Math.max(0, used))}%` }} />
            </span>
            <span className="text-[11px] text-muted-foreground">{t("limitUse", { limit: formatNumber(Math.round(row.creditLimit)), pct: formatPercent(used) })}</span>
          </span>
        ) : (
          <span className="text-[11px] text-muted-foreground">{t("noLimit")}</span>
        )}
      </button>
      {open ? (
        <div className="flex flex-col gap-2 border-t bg-muted/30 px-4 py-3">
          {row.plans.map((plan) => (
            <div key={`${plan.ref}-${plan.date}`} className="flex flex-col gap-1.5 rounded-xl border bg-card p-3">
              <span className="text-xs font-semibold">
                {plan.ref} · {formatDay(plan.date, locale)}
              </span>
              {plan.instalments.map((line) => (
                <span key={line.due} className="flex items-center gap-2 text-xs">
                  <span aria-hidden className={cn("size-1.5 rounded-full", line.lateDays > 0 ? "bg-destructive" : "bg-primary")} />
                  <span className="flex-1">{formatDay(line.due, locale)}</span>
                  {line.lateDays > 0 ? <span className="text-destructive">{t("daysLate", { days: line.lateDays })}</span> : null}
                  <span dir="ltr" className="font-semibold tabular-nums">{formatNumber(Math.round(line.amount))}</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      ) : null}
    </li>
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
function SalesOpportunitiesCard({ data, loading, onReload }: { data: SalesInsight; loading: boolean; onReload: () => void }) {
  const t = useTranslations("insights");
  const locale = useLocale() as Locale;
  const [open, setOpen] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const rows = data.ok ? data.opportunities.filter((row) => !query.trim() || row.name.toLowerCase().includes(query.trim().toLowerCase())) : [];

  return (
    <BrownCard
      icon={<TargetIcon aria-hidden className="size-5" />}
      title={t("salesTitle")}
      subtitle={t("salesSub")}
      open={open}
      onToggle={() => setOpen((value) => !value)}
      face={
        data.ok ? (
          <span className="grid grid-cols-3 gap-2">
            <BrownStat label={t("allCustomers")} value={formatNumber(data.customers)} />
            <BrownStat label={t("regulars")} value={formatNumber(data.regulars)} />
            <BrownStat label={t("inactive")} value={formatNumber(Math.max(0, data.customers - data.regulars))} />
          </span>
        ) : (
          <span className="text-xs text-white/80">{t("failed")}</span>
        )
      }
    >
      {data.ok ? (
        <>
          <span className="text-sm font-semibold">{t("needVisit", { count: data.opportunities.length })}</span>
          <SearchBox value={query} onChange={setQuery} onRefresh={onReload} refreshing={loading} />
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
      ) : (
        <p className="rounded-2xl border border-dashed py-6 text-center text-sm text-muted-foreground">{t("failed")}</p>
      )}
    </BrownCard>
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
            {row.regular ? <span className="rounded-full bg-success-soft px-2 py-0.5 text-[10px] font-bold text-success">{t("regular")}</span> : null}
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
