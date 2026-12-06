"use client";

import { CheckIcon } from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Suspense, useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const STEP_MS = 1600;
/** The loading card stays at least this long, even when the data comes back sooner. */
const MIN_MS = 2000;
/** Once the data is in, each remaining step is ticked this fast, then all ticks stay for DONE_MS before the page shows. */
const FINISH_STEP_MS = 350;
const DONE_MS = 500;

/**
 * The current loading (browser only), shared by every card instance so the steps carry on when the card is swapped:
 * when it started, how many steps it has, and when the data arrived (0 while still waiting).
 */
const clock = { startedAt: 0, count: 0, finishAt: 0 };
const markStart = (count?: number) => {
  if (typeof window !== "undefined" && !clock.startedAt) clock.startedAt = Date.now();
  if (count) clock.count = count;
  return clock.startedAt;
};
/** Step reached while waiting: one every STEP_MS, holding on the last one until the data arrives. */
const runningStep = (at: number, count: number) => Math.max(0, Math.min(Math.floor((at - clock.startedAt) / STEP_MS), count - 1));
/** Current step; equals count once every step is ticked. */
const stepAt = (count: number) => {
  if (!clock.startedAt) return 0;
  if (!clock.finishAt) return runningStep(Date.now(), count);
  return Math.min(runningStep(clock.finishAt, count) + 1 + Math.floor((Date.now() - clock.finishAt) / FINISH_STEP_MS), count);
};

/**
 * Suspense boundary whose loading card stays at least MIN_MS and, once the data is in, ticks every
 * remaining step before it gives way to the page. Slow data keeps the card until it arrives.
 */
export function LoadingBoundary({ fallback, children }: { fallback: React.ReactNode; children: React.ReactNode }) {
  return (
    <Suspense fallback={fallback}>
      <MinimumHold fallback={fallback}>{children}</MinimumHold>
    </Suspense>
  );
}

function MinimumHold({ fallback, children }: { fallback: React.ReactNode; children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let finishTimer = 0;
    const waitTimer = window.setTimeout(
      () => {
        // Data is in: tick the remaining steps quickly, keep the ticks briefly, then show the page.
        const now = Date.now();
        const count = clock.count;
        clock.finishAt = now;
        const remaining = count > 1 ? count - 1 - runningStep(now, count) : 0;
        finishTimer = window.setTimeout(
          () => {
            clock.startedAt = 0;
            clock.finishAt = 0;
            clock.count = 0;
            setReady(true);
          },
          count > 1 ? remaining * FINISH_STEP_MS + DONE_MS : 0,
        );
      },
      Math.max(0, MIN_MS - (Date.now() - markStart())),
    );
    return () => {
      window.clearTimeout(waitTimer);
      window.clearTimeout(finishTimer);
    };
  }, []);
  return ready ? children : fallback;
}

/**
 * Shown while a page reads its data from Odoo: the Odoo logo inside a spinning ring,
 * the title, the steps ticked off one by one, a sliding bar and a hint. Purely informative.
 */
export function LoadingStatus({
  title,
  steps,
  hint,
}: {
  title: string;
  steps: string[];
  hint: string;
}) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    markStart(steps.length);
    if (steps.length < 2) return;
    // Steps follow the shared clock, so they carry on when the card is swapped and finish once the data is in.
    const id = window.setInterval(() => setStep(stepAt(steps.length)), 250);
    return () => window.clearInterval(id);
  }, [steps.length]);

  return (
    <>
    <div
      role="status"
      aria-live="polite"
      className="loading-status-web relative mx-auto flex w-full max-w-md flex-col items-center gap-5 overflow-hidden rounded-3xl border bg-card/90 px-6 pt-8 pb-6 text-center shadow-[0_20px_60px_-25px_rgba(116,76,39,0.45)] backdrop-blur sm:px-8"
    >
      {/* Soft glow behind the logo. */}
      <div
        aria-hidden
        className="pointer-events-none absolute -top-24 left-1/2 size-64 -translate-x-1/2 rounded-full bg-[#714B67]/15 blur-3xl"
      />

      <div className="relative flex size-24 items-center justify-center">
        <span
          aria-hidden
          className="absolute inset-0 animate-ping rounded-full bg-[#714B67]/10 [animation-duration:2.2s] motion-reduce:hidden"
        />
        <span
          aria-hidden
          className="absolute inset-0 animate-spin rounded-full [animation-duration:1.4s] motion-reduce:animate-none"
          style={{
            background:
              "conic-gradient(from 0deg, transparent 0deg, #714B67 220deg, #017E84 360deg)",
            mask: "radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))",
          }}
        />
        <span className="relative flex size-[76px] items-center justify-center rounded-full bg-white shadow-inner ring-1 ring-black/5">
          <Image
            src="/brand/odoo.webp"
            alt="Odoo"
            width={52}
            height={52}
            priority
            className="animate-pulse object-contain [animation-duration:2s] motion-reduce:animate-none"
          />
        </span>
      </div>

      <div className="relative flex flex-col gap-1">
        <p className="text-base font-bold">{title}</p>
        <p
          key={step}
          className="animate-in text-sm text-muted-foreground duration-300 fade-in-0 slide-in-from-bottom-1"
        >
          {steps[Math.min(step, steps.length - 1)]}
        </p>
      </div>

      {steps.length > 1 ? (
        <ol className="relative flex w-full flex-col gap-2 text-start">
          {steps.map((s, i) => {
            const done = i < step;
            const current = i === step;
            return (
              <li
                key={s}
                className={cn(
                  "flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs transition-colors duration-300",
                  current
                    ? "bg-[#714B67]/8 font-semibold text-foreground"
                    : done
                      ? "text-foreground/80"
                      : "text-muted-foreground/60",
                )}
              >
                <span
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full border text-[10px] transition-all duration-300",
                    done && "border-transparent bg-[#017E84] text-white",
                    current && "border-[#714B67] text-[#714B67]",
                  )}
                >
                  {done ? (
                    <CheckIcon className="size-3" />
                  ) : current ? (
                    <span className="size-1.5 animate-pulse rounded-full bg-[#714B67]" />
                  ) : (
                    i + 1
                  )}
                </span>
                {s}
              </li>
            );
          })}
        </ol>
      ) : null}

      {/* Indeterminate bar: a gradient segment sliding across. */}
      <div
        aria-hidden
        className="relative h-1.5 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className="absolute inset-y-0 w-2/5 animate-[loading-slide_1.4s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-[#714B67] to-[#017E84] motion-reduce:animate-none" />
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground/80">
        {hint}
      </p>
      <style>{`@keyframes loading-slide { 0% { inset-inline-start: -40%; } 100% { inset-inline-start: 100%; } }`}</style>
    </div>
      <div
        role="status"
        aria-label={title}
        aria-live="polite"
        className="loading-status-app hidden items-center justify-center"
      >
        <span
          aria-hidden
          className="loading-status-indicator relative flex size-11 items-center justify-center"
        >
          <span className="loading-status-ring absolute inset-0 rounded-full" />
          <span
            className="brand-mask relative z-10 size-6 text-primary"
            style={{ maskImage: "url(/brand/ns-mark.png)" }}
          />
        </span>
      </div>
    </>
  );
}

export function PageLoadingStatus() {
  const t = useTranslations("common.loading");
  return (
    <div aria-busy className="flex min-h-[50vh] items-center justify-center">
      <div className="w-full max-w-lg">
        <LoadingStatus
          title={t("title")}
          steps={[t("step1"), t("step2"), t("step3")]}
          hint={t("hint")}
        />
      </div>
    </div>
  );
}
