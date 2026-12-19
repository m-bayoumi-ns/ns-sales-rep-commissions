import { UnplugIcon } from "lucide-react";
import { connection } from "next/server";
import { getLocale, getTranslations } from "next-intl/server";
import { readOdooHealth } from "@/lib/data/odoo-health";

/**
 * While Odoo is down (lib/data/odoo-health.ts): a bar on every page saying the figures are from the last update and
 * when that was. The pages keep working on their last copies; the bar goes away when Odoo answers again.
 */
export async function OdooHealthNotice() {
  await connection();
  const health = await readOdooHealth();
  if (!health || health.ok) return null;
  const t = await getTranslations("odooHealth");
  const locale = await getLocale();
  const when = health.lastOkAt
    ? new Intl.DateTimeFormat(locale === "ar" ? "ar-EG" : "en-GB", { dateStyle: "full", timeStyle: "short", timeZone: "Africa/Cairo" }).format(new Date(health.lastOkAt))
    : null;
  return (
    <div role="status" className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-800 dark:text-amber-300">
      <UnplugIcon aria-hidden className="size-4 shrink-0" />
      <span className="font-semibold">{t("title")}</span>
      <span>{when ? t("lastUpdate", { date: when }) : t("noDate")}</span>
    </div>
  );
}
