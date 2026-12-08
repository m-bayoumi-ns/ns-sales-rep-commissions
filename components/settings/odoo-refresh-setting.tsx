"use client";

import { DatabaseIcon, Loader2Icon, RefreshCwIcon, SaveIcon, ServerIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Locale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/format";
import { pullOdooNowAction, setOdooRefreshAction } from "@/lib/cache/refresh-actions";
import type { OdooRefresh } from "@/lib/cache/refresh";
import type { CacheStatus } from "@/lib/cache/shared";
import { cn } from "@/lib/utils";

const PRESETS = [0.25, 0.5, 1, 3, 6, 12];
/** The refresher writes its status at least every 5 minutes; silent for longer than this = stopped. */
const DOWN_MS = 15 * 60_000;

type Status = Pick<CacheStatus, "seenAt" | "round" | "nextAt"> | null;

/** How often the data server pulls Odoo again (the site only reads the copies it saves), and how it's doing. */
export function OdooRefreshSetting({ initial, status }: { initial: OdooRefresh; status: Status }) {
  const t = useTranslations("settings.odooRefresh");
  const locale = useLocale() as Locale;
  const [saved, setSaved] = useState(initial);
  const [hours, setHours] = useState(String(initial.hours));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const [pulling, startPull] = useTransition();
  const [now] = useState(() => Date.now());
  const h = Number(hours);
  const hoursOk = Number.isFinite(h) && h >= 0.25 && h <= 168;
  const dirty = h !== saved.hours;
  const date = (t: number) => formatDateTime(new Date(t), locale);
  const down = !status || now - status.seenAt > DOWN_MS;

  const save = () =>
    start(async () => {
      setMessage(null);
      const result = await setOdooRefreshAction({ hours: h });
      if (!result.ok) return setMessage({ ok: false, text: t(`errors.${result.error}`) });
      setSaved(result.refresh);
      setHours(String(result.refresh.hours));
      setMessage({ ok: true, text: t("saved") });
    });

  const pull = () =>
    startPull(async () => {
      setMessage(null);
      const result = await pullOdooNowAction();
      if (!result.ok) return setMessage({ ok: false, text: t(`errors.${result.error}`) });
      setSaved(result.refresh);
      setMessage({ ok: true, text: t("pulled") });
    });

  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-5 shadow-sm">
      <div>
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <DatabaseIcon aria-hidden className="size-4 text-violet-700 dark:text-violet-400" />
          {t("title")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("description")}</p>
        <p className="mt-2 text-sm font-medium">{t("current", { hours: saved.hours })}</p>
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

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium">{t("every")}</span>
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={h === p}
            onClick={() => setHours(String(p))}
            className={cn("rounded-full border px-3 py-1 text-xs font-medium transition-colors", h === p ? "border-violet-500 bg-violet-600 text-white" : "bg-background text-muted-foreground hover:bg-muted hover:text-foreground")}
          >
            {p < 1 ? t("minutesShort", { n: p * 60 }) : t("hoursShort", { n: p })}
          </button>
        ))}
        <label className="flex items-center gap-1.5 text-sm">
          <span className="text-muted-foreground">{t("custom")}</span>
          <Input type="number" inputMode="decimal" min={0.25} max={168} step={0.25} value={hours} onChange={(e) => setHours(e.target.value)} aria-invalid={!hoursOk} className="h-8 w-24" />
          <span className="text-muted-foreground">{t("hoursUnit")}</span>
        </label>
        {!hoursOk ? <p role="alert" className="w-full text-xs text-destructive">{t("hoursRange")}</p> : null}
      </div>

      {message ? <p role={message.ok ? "status" : "alert"} className={cn("text-sm", message.ok ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")}>{message.text}</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" disabled={busy || !dirty || !hoursOk} onClick={save} className="bg-[#744c27] text-white hover:bg-[#5c3b1e]">
          {busy ? <Loader2Icon aria-hidden className="animate-spin" /> : <SaveIcon aria-hidden />}
          {t("save")}
        </Button>
        <Button type="button" variant="outline" disabled={pulling} onClick={pull}>
          {pulling ? <Loader2Icon aria-hidden className="animate-spin" /> : <RefreshCwIcon aria-hidden />}
          {t("pullNow")}
        </Button>
        {saved.refreshedAt ? <span className="text-xs text-muted-foreground">{t("lastPull", { date: date(Date.parse(saved.refreshedAt)) })}</span> : null}
      </div>
    </section>
  );
}
