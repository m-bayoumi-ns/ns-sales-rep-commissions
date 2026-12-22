"use client";

import { DatabaseIcon, ExternalLinkIcon, ServerIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import type { Locale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/format";
import { ODOO_PULL_PAGE, pullBlocked } from "@/lib/odoo-pull";
import type { OdooRefresh } from "@/lib/cache/refresh";
import type { CacheStatus } from "@/lib/cache/shared";
import { cn } from "@/lib/utils";

/** The refresher writes its status at least every 5 minutes; silent for longer than this = stopped. */
const DOWN_MS = 15 * 60_000;

type Status = Pick<CacheStatus, "seenAt" | "round" | "nextAt"> | null;

/**
 * How the data server pulls Odoo for this site, and how it's doing. The schedule itself is set for every
 * project in one place, ns-pulling-data's page "مواعيد سحب أودو" (lib/odoo-pull.ts).
 */
export function OdooPullStatus({ rule, status }: { rule: OdooRefresh; status: Status }) {
  const t = useTranslations("settings.odooRefresh");
  const locale = useLocale() as Locale;
  const [now] = useState(() => Date.now());
  const date = (t: number) => formatDateTime(new Date(t), locale);
  const down = !status || now - status.seenAt > DOWN_MS;
  const blocked = pullBlocked(rule, new Date(now));

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-sm">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <DatabaseIcon aria-hidden className="size-4 text-violet-700 dark:text-violet-400" />
          {t("title")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
        <p className="mt-2 text-sm font-medium">
          {blocked === "paused"
            ? t("paused")
            : blocked === "outside_window"
              ? t("outside")
              : rule.hours < 1
                ? t("currentMinutes", { minutes: Math.round(rule.hours * 60) })
                : t("current", { hours: rule.hours })}
        </p>
      </div>

      <div className={cn("flex flex-col gap-1 rounded-lg border px-3 py-2.5 text-sm", down ? "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40" : "bg-muted/40")}>
        <span className="flex items-center gap-2 font-semibold">
          <ServerIcon aria-hidden className={cn("size-4", down ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400")} />
          {down ? t("server.down") : t("server.up")}
        </span>
        {status?.round ? (
          <span className="text-muted-foreground">
            {t("server.lastRound", { date: date(status.round.finishedAt), seconds: status.round.seconds })}
            {status.nextAt && !down ? ` · ${t("server.next", { date: date(status.nextAt) })}` : ""}
          </span>
        ) : null}
        {status?.round?.failed.length ? <span className="text-destructive">{t("server.failed", { names: status.round.failed.join("، ") })}</span> : null}
        {down && status ? <span className="text-muted-foreground">{t("server.seen", { date: date(status.seenAt) })}</span> : null}
      </div>

      <a href={ODOO_PULL_PAGE} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-violet-700 hover:underline dark:text-violet-400">
        {t("manage")}
        <ExternalLinkIcon aria-hidden className="size-4" />
      </a>
    </section>
  );
}
