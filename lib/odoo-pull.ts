/**
 * Odoo pull schedule for every ns-* project that pulls Odoo itself, kept in ONE file on the data server
 * (App_Settings/odoo-pull.json). Only ns-pulling-data's page "مواعيد سحب أودو" (/odoo-pull) writes it;
 * each project's refresher on the data server reads its own entry once a minute.
 * The same file is copied as lib/odoo-pull.ts into every project: change it in ns-pulling-data first, then copy it.
 *
 * Two kinds of pull, to keep Odoo light in working hours:
 *   - full:  everything (all months, balances, catalogs …), once a night at `full`, saved on the data server;
 *   - quick: only what changes during the day (today's slice of the dated data, a few live states such as stock),
 *            at each time in `times` and, when `every` is on, every N minutes between its from and to.
 * The pages show the night copy of a month up to yesterday plus today's quick copy.
 * Times are Cairo time (HH:MM).
 */
export const ODOO_PULL_KEY = "App_Settings/odoo-pull.json";
/** The page that sets it (each project's Settings links here). */
export const ODOO_PULL_PAGE = "https://ns-pulling-data.bayoumi.dev/ar/odoo-pull";

export type PullKind = "full" | "quick";
export type QuickEvery = { enabled: boolean; minutes: number; from: string; to: string };
export type PullTimes = {
  /** Quick pulls at these times every day. */
  times: string[];
  /** Also a quick pull every `minutes` between `from` and `to` (for pages that follow the day closely). */
  every: QuickEvery;
  /** The full pull, once a night. */
  full: string;
};
export type ProjectPull = {
  /** This project only: no pulls until switched on again. */
  paused: boolean;
  /** false = follow the times set for all projects. */
  ownTimes: boolean;
  times: PullTimes;
  /** "Pull now" (full): everything again within a minute. */
  refreshedAt: string | null;
  /** "Pull now" (quick): today's data again within a minute. */
  quickAt: string | null;
};
export type OdooPullSettings = {
  schema: 2;
  /** Stops every project's pull at once. */
  paused: boolean;
  times: PullTimes;
  projects: Record<string, ProjectPull>;
  updatedAt: string | null;
  updatedBy: string | null;
};

/** The projects that pull Odoo on their own. minMinutes: the shortest "every" for a quick pull. */
export const ODOO_PULL_PROJECTS = [
  { id: "ns-home", minMinutes: 5 },
  { id: "ns-order-tracker", minMinutes: 5 },
  { id: "ns-order-stages", minMinutes: 5 },
  { id: "ns-payment-methods", minMinutes: 15 },
  { id: "ns-sales-rep-commissions", minMinutes: 15 },
  { id: "ns-stock", minMinutes: 15 },
  { id: "ns-display", minMinutes: 15 },
  { id: "ns-ai-planning", minMinutes: 60 },
] as const;
export type OdooPullProjectId = (typeof ODOO_PULL_PROJECTS)[number]["id"];
export const MAX_QUICK_TIMES = 24;

export const DEFAULT_TIMES: PullTimes = {
  times: ["10:00", "13:00", "16:00", "19:00", "22:00"],
  every: { enabled: false, minutes: 30, from: "10:00", to: "22:00" },
  full: "03:00",
};

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const hhmm = (v: unknown, fallback: string) => (typeof v === "string" && HHMM.test(v) ? v : fallback);
const isTime = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));
export const minMinutesOf = (id: string) => ODOO_PULL_PROJECTS.find((x) => x.id === id)?.minMinutes ?? 15;

export function cleanTimes(raw: Partial<PullTimes> | null | undefined, minMinutes = 5): PullTimes {
  const d = DEFAULT_TIMES;
  const times = Array.isArray(raw?.times)
    ? [...new Set(raw.times.filter((t): t is string => typeof t === "string" && HHMM.test(t)))].sort().slice(0, MAX_QUICK_TIMES)
    : d.times;
  const e = raw?.every;
  const minutes =
    typeof e?.minutes === "number" && Number.isFinite(e.minutes) ? Math.min(24 * 60, Math.max(minMinutes, Math.round(e.minutes))) : Math.max(minMinutes, d.every.minutes);
  return {
    times,
    every: { enabled: typeof e?.enabled === "boolean" ? e.enabled : d.every.enabled, minutes, from: hhmm(e?.from, d.every.from), to: hhmm(e?.to, d.every.to) },
    full: hhmm(raw?.full, d.full),
  };
}

export function defaultProjectPull(): ProjectPull {
  return { paused: false, ownTimes: false, times: DEFAULT_TIMES, refreshedAt: null, quickAt: null };
}

export function cleanProjectPull(id: string, raw: Partial<ProjectPull> | null | undefined): ProjectPull {
  return {
    paused: typeof raw?.paused === "boolean" ? raw.paused : false,
    ownTimes: typeof raw?.ownTimes === "boolean" ? raw.ownTimes : false,
    times: cleanTimes(raw?.times, minMinutesOf(id)),
    refreshedAt: isTime(raw?.refreshedAt) ? raw.refreshedAt : null,
    quickAt: isTime(raw?.quickAt) ? raw.quickAt : null,
  };
}

/** The first version of this file kept "every N hours" and working hours: each project keeps that as a quick "every". */
type V1Window = { enabled?: boolean; start?: string; end?: string };
type V1Project = { paused?: boolean; hours?: number; ownWindow?: boolean; window?: V1Window; refreshedAt?: string | null };
type V1 = { schema?: 1; paused?: boolean; window?: V1Window; projects?: Record<string, V1Project> };

function fromV1(raw: V1): Partial<OdooPullSettings> {
  const span = (w: V1Window | undefined) => (w?.enabled ? { from: hhmm(w.start, "00:00"), to: hhmm(w.end, "00:00") } : { from: "00:00", to: "00:00" });
  const projects: Record<string, ProjectPull> = {};
  for (const [id, p] of Object.entries(raw.projects ?? {})) {
    projects[id] = cleanProjectPull(id, {
      paused: p.paused,
      ownTimes: true,
      times: { times: [], every: { enabled: true, minutes: Math.round((p.hours ?? 1) * 60), ...span(p.ownWindow ? p.window : raw.window) }, full: DEFAULT_TIMES.full },
      refreshedAt: p.refreshedAt ?? null,
    });
  }
  return { schema: 2, paused: raw.paused, projects };
}

export function cleanOdooPull(input: Partial<OdooPullSettings> | V1 | null | undefined): OdooPullSettings {
  const raw = input && input.schema !== 2 && "projects" in input ? fromV1(input as V1) : (input as Partial<OdooPullSettings> | null | undefined);
  const projects: Record<string, ProjectPull> = {};
  for (const p of ODOO_PULL_PROJECTS) projects[p.id] = cleanProjectPull(p.id, raw?.projects?.[p.id]);
  return {
    schema: 2,
    paused: typeof raw?.paused === "boolean" ? raw.paused : false,
    times: cleanTimes(raw?.times),
    projects,
    updatedAt: isTime(raw?.updatedAt) ? raw.updatedAt : null,
    updatedBy: typeof raw?.updatedBy === "string" ? raw.updatedBy : null,
  };
}

/** What one project's refresher follows. */
export type ProjectPullRule = { paused: boolean; times: PullTimes; refreshedAt: string | null; quickAt: string | null };

export function projectPullRule(settings: OdooPullSettings, id: string): ProjectPullRule {
  const p = settings.projects[id] ?? defaultProjectPull();
  return { paused: settings.paused || p.paused, times: p.ownTimes ? p.times : settings.times, refreshedAt: p.refreshedAt, quickAt: p.quickAt };
}

// ── Cairo clock ──
const MINUTE = 60_000;
const DAY = 86_400_000;

/** Minutes since Cairo midnight at `at`. */
export function cairoMinutes(at: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(new Date(at))
      .map((x) => [x.type, x.value]),
  );
  return Number(p.hour) * 60 + Number(p.minute);
}

const toMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** The latest moment at or before `now` when the Cairo clock showed `time` (today's, else yesterday's). */
export function lastOccurrence(time: string, now: number): number {
  const startOfMinute = Math.floor(now / MINUTE) * MINUTE;
  const back = (cairoMinutes(now) - toMinutes(time) + 24 * 60) % (24 * 60);
  return startOfMinute - back * MINUTE;
}

/** Inside from–to (end before start = past midnight; equal = all day). */
export function inSpan(from: string, to: string, now: number): boolean {
  const t = cairoMinutes(now);
  const a = toMinutes(from);
  const b = toMinutes(to);
  if (a === b) return true;
  return a < b ? t >= a && t < b : t >= a || t < b;
}

export type PullHistory = { fullAt: number | null; quickAt: number | null };

/**
 * Which pull is due now (null = none): a full one when none was done yet, "Pull now" (full) was pressed or tonight's
 * full time passed since the last; else a quick one when "Pull now" (quick) was pressed, one of today's quick times
 * passed since the last pull, or `every` is on and its period passed inside its hours. Paused = none.
 */
export function duePull(rule: ProjectPullRule, last: PullHistory, now: number): { kind: PullKind; reason: string } | null {
  if (rule.paused) return null;
  const t = rule.times;
  const fullAt = last.fullAt ?? 0;
  if (!last.fullAt) return { kind: "full", reason: "first full pull" };
  if (rule.refreshedAt && Date.parse(rule.refreshedAt) > fullAt) return { kind: "full", reason: "Pull now (full)" };
  if (fullAt < lastOccurrence(t.full, now)) return { kind: "full", reason: `night pull ${t.full}` };

  const lastAny = Math.max(fullAt, last.quickAt ?? 0);
  if (rule.quickAt && Date.parse(rule.quickAt) > lastAny) return { kind: "quick", reason: "Pull now (quick)" };
  // Only today's times: one from yesterday was covered by the night pull.
  const midnight = Math.floor(now / MINUTE) * MINUTE - cairoMinutes(now) * MINUTE;
  for (const time of [...t.times].reverse()) {
    const at = lastOccurrence(time, now);
    if (at >= midnight && at > lastAny) return { kind: "quick", reason: `at ${time}` };
  }
  if (t.every.enabled && inSpan(t.every.from, t.every.to, now) && now - lastAny >= t.every.minutes * MINUTE) {
    return { kind: "quick", reason: `every ${t.every.minutes} min` };
  }
  return null;
}

/** When the next pull of each kind comes after `now` (for the page), or null when paused. */
export function nextPulls(rule: ProjectPullRule, now: number): { full: number; quick: number | null } | null {
  if (rule.paused) return null;
  const t = rule.times;
  const full = lastOccurrence(t.full, now) + DAY;
  const candidates = t.times.map((time) => lastOccurrence(time, now) + DAY);
  if (t.every.enabled) candidates.push(inSpan(t.every.from, t.every.to, now) ? now + t.every.minutes * MINUTE : lastOccurrence(t.every.from, now) + DAY);
  return { full, quick: candidates.length ? Math.min(...candidates) : null };
}

/** The Cairo date (YYYY-MM-DD) at `at`: the "today" of the quick pulls. */
export function cairoDay(at = Date.now()): string {
  return new Date(at).toLocaleDateString("en-CA", { timeZone: "Africa/Cairo" });
}
