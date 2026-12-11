import type { Metadata } from "next";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { LoadingBoundary, PageLoadingStatus } from "@/components/common/loading-status";
import { ProductBuyers } from "@/components/commissions/product-buyers";
import { AndroidBottomNav } from "@/components/layout/android-bottom-nav";
import { requireUser } from "@/lib/auth/dal";
import { currentMonth } from "@/lib/finance/core";
import { loadMonthSetup, visibleReps } from "@/lib/commissions/view";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("productBuyers");
  return { title: t("title") };
}

export default function ProductBuyersPage({ searchParams }: PageProps<"/[locale]/more/product-buyers">) {
  return (
    <LoadingBoundary fallback={<PageLoadingStatus />}>
      <Page searchParams={searchParams} />
    </LoadingBoundary>
  );
}

/** "عملاء الصنف": which of the seller's customers bought a product most, and when last (from "More"). */
async function Page({ searchParams }: { searchParams: PageProps<"/[locale]/more/product-buyers">["searchParams"] }) {
  await connection();
  const user = await requireUser();
  const t = await getTranslations("productBuyers");
  const params = await searchParams;
  const pick = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const month = pick(params.month);
  const wanted = pick(params.rep);
  // The seller the user may see: the one in the link, or their only one. Linked to Odoo, or no data.
  const reps = visibleReps(user, (await loadMonthSetup(currentMonth())).reps).filter((rep) => rep.odooUserId);
  const rep = reps.find((entry) => entry.key === wanted) ?? (reps.length === 1 ? reps[0] : null);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-3">
      {rep ? <ProductBuyers repKey={rep.key} month={month} /> : <p className="rounded-2xl border border-dashed py-8 text-center text-sm text-muted-foreground">{t("noRep")}</p>}
      <AndroidBottomNav active="more" month={month} rep={wanted} />
    </div>
  );
}
