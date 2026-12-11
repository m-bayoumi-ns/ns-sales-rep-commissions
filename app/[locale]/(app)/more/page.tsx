import { CalendarCheck2Icon, ChevronRightIcon, ClipboardListIcon, MegaphoneIcon, MessageCircleIcon, PackageIcon, PackageSearchIcon, PaletteIcon, PlusCircleIcon, ReceiptTextIcon, TicketIcon, UserRoundCogIcon } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { LoadingBoundary, PageLoadingStatus } from "@/components/common/loading-status";
import { AndroidBottomNav } from "@/components/layout/android-bottom-nav";
import { Link } from "@/i18n/navigation";
import { requireUser } from "@/lib/auth/dal";
import { cn } from "@/lib/utils";

/** The Odoo portal the sellers sign in to with their own Odoo user (same as the Android app's "More"). */
const PORTAL_URL = (process.env.ODOO_PORTAL_URL || "https://dev11-pcp-nagibselim-v17.odoo.com").replace(/\/+$/, "");
/** Support on WhatsApp (the same number as on the sign-in page). */
const SUPPORT_WHATSAPP = "201277909022";

const TILES = [
  { key: "announcements", path: "/my/announcements", icon: MegaphoneIcon, tone: "bg-red-500/12 text-red-600 dark:text-red-300" },
  { key: "newTicket", path: "/my/tickets/new", icon: PlusCircleIcon, tone: "bg-blue-500/12 text-blue-600 dark:text-blue-300" },
  { key: "tickets", path: "/my/tickets", icon: TicketIcon, tone: "bg-violet-500/12 text-violet-600 dark:text-violet-300" },
  { key: "leads", path: "/my/crm_leads", icon: ClipboardListIcon, tone: "bg-teal-500/12 text-teal-600 dark:text-teal-300" },
  { key: "stock", path: "/my/product_search", icon: PackageSearchIcon, tone: "bg-orange-500/12 text-orange-600 dark:text-orange-300" },
  { key: "colors", path: "/my/product_search_template", icon: PaletteIcon, tone: "bg-pink-500/12 text-pink-600 dark:text-pink-300" },
  { key: "ledger", path: "/my/partner_ledger", icon: ReceiptTextIcon, tone: "bg-green-500/12 text-green-600 dark:text-green-300" },
  { key: "activities", path: "/my/activities", icon: CalendarCheck2Icon, tone: "bg-yellow-500/15 text-yellow-700 dark:text-yellow-300" },
] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("more");
  return { title: t("title") };
}

function Tile({ icon: Icon, tone, title, sub }: { icon: typeof MegaphoneIcon; tone: string; title: string; sub: string }) {
  return (
    <>
      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-2xl", tone)}>
        <Icon aria-hidden className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-semibold">{title}</span>
        <span className="truncate text-xs text-muted-foreground">{sub}</span>
      </span>
      <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
    </>
  );
}

const tileClass = "flex items-center gap-3 rounded-2xl border bg-card px-4 py-3 shadow-xs transition-colors hover:bg-accent/40";

export default function MorePage({ searchParams }: PageProps<"/[locale]/more">) {
  return (
    <LoadingBoundary fallback={<PageLoadingStatus />}>
      <More searchParams={searchParams} />
    </LoadingBoundary>
  );
}

/** "More" (المزيد): the seller's Odoo portal pages (in a new tab, signed in with their own Odoo user), support, account. */
async function More({ searchParams }: { searchParams: PageProps<"/[locale]/more">["searchParams"] }) {
  await connection();
  await requireUser();
  const t = await getTranslations("more");
  const t2 = await getTranslations("productBuyers");
  const locale = await getLocale();
  const params = await searchParams;
  const month = Array.isArray(params.month) ? params.month[0] : params.month;
  const rep = Array.isArray(params.rep) ? params.rep[0] : params.rep;
  const portal = `${PORTAL_URL}${locale === "ar" ? "/ar" : ""}`;

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-3">
      <div className="px-1">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("sub")}</p>
      </div>
      <h2 className="px-1 pt-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{t("portal")}</h2>
      {TILES.map((tile) => (
        <a key={tile.key} href={`${portal}${tile.path}`} target="_blank" rel="noopener noreferrer" className={tileClass}>
          <Tile icon={tile.icon} tone={tile.tone} title={t(`tiles.${tile.key}.title`)} sub={t(`tiles.${tile.key}.sub`)} />
        </a>
      ))}
      <p className="px-1 text-xs text-muted-foreground">{t("portalNote")}</p>
      <Link href={{ pathname: "/more/product-buyers", query: { ...(month ? { month } : {}), ...(rep ? { rep } : {}) } }} className={cn(tileClass, "mt-2")}>
        <Tile icon={PackageIcon} tone="bg-teal-500/12 text-teal-600 dark:text-teal-300" title={t2("title")} sub={t2("sub")} />
      </Link>
      <a href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(t("supportText"))}`} target="_blank" rel="noopener noreferrer" className={tileClass}>
        <Tile icon={MessageCircleIcon} tone="bg-[#25D366]/15 text-[#128C7E]" title={t("support.title")} sub={t("support.sub")} />
      </a>
      <Link href={{ pathname: "/account", query: { ...(month ? { month } : {}), ...(rep ? { rep } : {}) } }} className={tileClass}>
        <Tile icon={UserRoundCogIcon} tone="bg-accent text-primary" title={t("account.title")} sub={t("account.sub")} />
      </Link>
      <AndroidBottomNav active="more" month={month} rep={rep} />
    </div>
  );
}
