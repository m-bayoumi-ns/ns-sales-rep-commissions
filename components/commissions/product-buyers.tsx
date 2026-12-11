"use client";

import { ChevronLeftIcon, ChevronRightIcon, PackageIcon, SearchIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";
import { Link } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { loadProductBuyers, type ProductBuyers as Buyers, type ProductSearch, searchSoldProducts } from "@/lib/commissions/customer-actions";
import type { ProductMatch } from "@/lib/commissions/customer-insights";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";

const day = (iso: string | null, locale: Locale) =>
  iso ? new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`)) : "—";
const qty = (value: number) => (Number.isInteger(value) ? formatNumber(value) : value.toLocaleString("en-US", { maximumFractionDigits: 2 }));

/** Type a product name or code → pick one of the products the seller sold → their customers who bought it most. */
export function ProductBuyers({ repKey, month }: { repKey: string; month?: string }) {
  const t = useTranslations("productBuyers");
  const locale = useLocale() as Locale;
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ProductSearch | null>(null);
  const [searching, startSearch] = useTransition();
  const [picked, setPicked] = useState<ProductMatch | null>(null);
  const [buyers, setBuyers] = useState<Buyers | null>(null);
  const [, startBuyers] = useTransition();

  // Search as they type (after a short pause), from 2 letters.
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const timer = setTimeout(() => startSearch(async () => setResults(await searchSoldProducts(repKey, q))), 400);
    return () => clearTimeout(timer);
  }, [query, repKey]);

  const open = (product: ProductMatch) => {
    setPicked(product);
    setBuyers(null);
    startBuyers(async () => setBuyers(await loadProductBuyers(repKey, product.templateId)));
  };

  const header = (
    <div className="flex items-center gap-2 px-1">
      {picked ? (
        <button type="button" onClick={() => setPicked(null)} aria-label={t("back")} className="flex size-9 items-center justify-center rounded-full hover:bg-accent">
          <ChevronLeftIcon aria-hidden className="size-5 rtl:rotate-180" />
        </button>
      ) : (
        <Link href={{ pathname: "/more", query: { ...(month ? { month } : {}), rep: repKey } }} aria-label={t("back")} className="flex size-9 items-center justify-center rounded-full hover:bg-accent">
          <ChevronLeftIcon aria-hidden className="size-5 rtl:rotate-180" />
        </Link>
      )}
      <div className="min-w-0">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      </div>
    </div>
  );

  if (!picked) {
    const products = query.trim().length >= 2 && results?.ok ? results.products : null;
    return (
      <>
        {header}
        <label className="relative">
          <span className="sr-only">{t("search")}</span>
          <SearchIcon aria-hidden className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-primary" />
          <input
            autoFocus
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("search")}
            className="h-11 w-full rounded-full border border-primary/40 bg-card ps-10 pe-3 text-sm shadow-xs outline-none focus-visible:border-primary focus-visible:ring-3 focus-visible:ring-ring/40 dark:bg-input/30"
          />
        </label>
        {query.trim().length < 2 ? (
          <p className="py-3 text-center text-sm text-muted-foreground">{t("hint")}</p>
        ) : searching || results == null ? (
          <div className="h-40 animate-pulse rounded-2xl border bg-card" />
        ) : !results.ok ? (
          <p className="py-3 text-center text-sm text-muted-foreground">{t("failed")}</p>
        ) : products && products.length === 0 ? (
          <p className="py-3 text-center text-sm text-muted-foreground">{t("none")}</p>
        ) : (
          products?.map((product) => (
            <button key={product.templateId} type="button" onClick={() => open(product)} className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-start shadow-xs transition-colors hover:bg-accent/40">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-primary">
                <PackageIcon aria-hidden className="size-4" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <bdi className="line-clamp-2 text-sm font-semibold">{product.name}</bdi>
                <span className="truncate text-xs text-muted-foreground">{[product.code, t("customersN", { count: product.customers })].filter(Boolean).join(" · ")}</span>
              </span>
              <span dir="ltr" className="shrink-0 text-sm font-bold text-primary tabular-nums">{formatNumber(Math.round(product.amount))}</span>
              <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
            </button>
          ))
        )}
      </>
    );
  }

  const list = buyers?.ok ? buyers.buyers : null;
  return (
    <>
      {header}
      <section className="relative isolate flex flex-col gap-2 overflow-hidden rounded-3xl bg-gradient-to-br from-[#805a34] via-[#704a2a] to-[#54381f] p-4 text-white shadow-sm">
        <span aria-hidden className="pointer-events-none absolute -end-16 -top-20 -z-10 size-52 rounded-full bg-amber-300/15 blur-3xl" />
        <bdi className="text-base font-bold">{picked.name}</bdi>
        {picked.code ? <span dir="ltr" className="text-start text-xs text-white/75 rtl:text-end">{picked.code}</span> : null}
        <span className="grid grid-cols-3 gap-2">
          {[
            [t("buyers"), formatNumber(list?.length ?? picked.customers)],
            [t("sales"), formatNumber(Math.round(list ? list.reduce((sum, row) => sum + row.amount, 0) : picked.amount))],
            [t("qty"), qty(list ? list.reduce((sum, row) => sum + row.qty, 0) : picked.qty)],
          ].map(([label, value]) => (
            <span key={label} className="flex flex-col gap-0.5 rounded-2xl border border-white/20 bg-white/10 px-3 py-2">
              <span className="truncate text-[11px] text-white/75">{label}</span>
              <span dir="ltr" className="text-start text-base font-bold tabular-nums rtl:text-end">{value}</span>
            </span>
          ))}
        </span>
      </section>
      {buyers == null ? (
        <div className="h-40 animate-pulse rounded-2xl border bg-card" />
      ) : !list ? (
        <p className="py-3 text-center text-sm text-muted-foreground">{t("failed")}</p>
      ) : list.length === 0 ? (
        <p className="py-3 text-center text-sm text-muted-foreground">{t("noBuyers")}</p>
      ) : (
        <ol className="divide-y overflow-hidden rounded-2xl border bg-card">
          {list.map((row, index) => (
            <li key={row.partnerId} className="flex items-center gap-3 px-4 py-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent text-xs font-bold text-primary">{index + 1}</span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <bdi className="truncate text-sm font-semibold">{row.name}</bdi>
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span aria-hidden className={cn("size-1.5 rounded-full", row.daysSince == null ? "bg-muted-foreground" : row.daysSince <= 60 ? "bg-success" : row.daysSince <= 180 ? "bg-warning" : "bg-destructive")} />
                  {t("last", { date: day(row.lastDate, locale) })} {row.daysSince != null ? t("daysAgo", { days: row.daysSince }) : null}
                </span>
                <span className="text-[11px] text-muted-foreground">{t("qtyN", { qty: qty(row.qty) })}</span>
              </span>
              <span dir="ltr" className="shrink-0 text-sm font-bold tabular-nums">{formatNumber(Math.round(row.amount))}</span>
            </li>
          ))}
        </ol>
      )}
      <p className="px-1 text-xs text-muted-foreground">{t("source")}</p>
    </>
  );
}
