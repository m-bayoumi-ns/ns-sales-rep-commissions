/**
 * Odoo pull schedule for every ns-* project that pulls Odoo itself, kept in ONE file on the data server
 * (App_Settings/odoo-pull.json). Only ns-pulling-data's page "مواعيد سحب أودو" (/odoo-pull) writes it;
 * each project's refresher on the data server reads its own entry once a minute.
 * The same file is copied as lib/odoo-pull.ts into every project: change it in ns-pulling-data first, then copy it.
 * Times are Cairo time; days 0 = Sunday … 6 = Saturday; an end before the start = overnight.
 */
export const ODOO_PULL_KEY = "App_Settings/odoo-pull.json";
/** The page that sets it (each project's Settings links here). */
export const ODOO_PULL_PAGE = "https://ns-pulling-data.bayoumi.dev/ar/odoo-pull";

export type PullWindow = { enabled: boolean; start: string; end: string; days: number[] };
export type ProjectPull = {
  /** This project only: no pulls until switched on again. */
  paused: boolean;
  /** Pull again every this many hours. */
  hours: number;
  /** false = follow the working hours set for all projects. */
  ownWindow: boolean;
  window: PullWindow;
  /** "Pull now": the refresher pulls everything again within a minute (even outside the working hours). */
  refreshedAt: string | null;
};
export type OdooPullSettings = {
  schema: 1;
  /** Stops every project's pull at once. */
  paused: boolean;
  window: PullWindow;
  projects: Record<string, ProjectPull>;
  updatedAt: string | null;
  updatedBy: string | null;
};

/** The projects that pull Odoo on their own, with the period they used before this page. */
export const ODOO_PULL_PROJECTS = [
  { id: "ns-home", defaultHours: 0.25, minHours: 0.05 },
  { id: "ns-order-tracker", defaultHours: 0.1, minHours: 0.05 },
  { id: "ns-order-stages", defaultHours: 0.25, minHours: 0.05 },
  { id: "ns-payment-methods", defaultHours: 0.5, minHours: 0.25 },
  { id: "ns-sales-rep-commissions", defaultHours: 0.5, minHours: 0.25 },
  { id: "ns-stock", defaultHours: 1, minHours: 0.25 },
  { id: "ns-display", defaultHours: 1, minHours: 0.25 },
  { id: "ns-ai-planning", defaultHours: 1, minHours: 0.25 },
] as const;
export type OdooPullProjectId = (typeof ODOO_PULL_PROJECTS)[number]["id"];
export const MAX_PULL_HOURS = 168;

export const DEFAULT_WINDOW: PullWindow = { enabled: false, start: "07:00", end: "23:00", days: [0, 1, 2, 3, 4, 5, 6] };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

function cleanWindow(raw: Partial<PullWindow> | null | undefined): PullWindow {
  const days = Array.isArray(raw?.days) ? [...new Set(raw.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : DEFAULT_WINDOW.days;
  return {
    enabled: typeof raw?.enabled === "boolean" ? raw.enabled : DEFAULT_WINDOW.enabled,
    start: typeof raw?.start === "string" && HHMM.test(raw.start) ? raw.start : DEFAULT_WINDOW.start,
    end: typeof raw?.end === "string" && HHMM.test(raw.end) ? raw.end : DEFAULT_WINDOW.end,
    days,
  };
}

const isTime = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v));

export function defaultProjectPull(id: string): ProjectPull {
  const p = ODOO_PULL_PROJECTS.find((x) => x.id === id);
  return { paused: false, hours: p?.defaultHours ?? 1, ownWindow: false, window: DEFAULT_WINDOW, refreshedAt: null };
}

export function cleanProjectPull(id: string, raw: Partial<ProjectPull> | null | undefined): ProjectPull {
  const d = defaultProjectPull(id);
  const min = ODOO_PULL_PROJECTS.find((x) => x.id === id)?.minHours ?? 0.25;
  const hours = typeof raw?.hours === "number" && Number.isFinite(raw.hours) ? Math.min(MAX_PULL_HOURS, Math.max(min, raw.hours)) : d.hours;
  return {
    paused: typeof raw?.paused === "boolean" ? raw.paused : d.paused,
    hours,
    ownWindow: typeof raw?.ownWindow === "boolean" ? raw.ownWindow : d.ownWindow,
    window: cleanWindow(raw?.window),
    refreshedAt: isTime(raw?.refreshedAt) ? raw.refreshedAt : null,
  };
}

export function cleanOdooPull(raw: Partial<OdooPullSettings> | null | undefined): OdooPullSettings {
  const projects: Record<string, ProjectPull> = {};
  for (const p of ODOO_PULL_PROJECTS) projects[p.id] = cleanProjectPull(p.id, raw?.projects?.[p.id]);
  return {
    schema: 1,
    paused: typeof raw?.paused === "boolean" ? raw.paused : false,
    window: cleanWindow(raw?.window),
    projects,
    updatedAt: isTime(raw?.updatedAt) ? raw.updatedAt : null,
    updatedBy: typeof raw?.updatedBy === "string" ? raw.updatedBy : null,
  };
}

/** What one project's refresher follows: its period and "Pull now", stopped by its own or the all-projects switch. */
export type ProjectPullRule = { hours: number; refreshedAt: string | null; paused: boolean; window: PullWindow };

export function projectPullRule(settings: OdooPullSettings, id: string): ProjectPullRule {
  const p = settings.projects[id] ?? defaultProjectPull(id);
  return { hours: p.hours, refreshedAt: p.refreshedAt, paused: settings.paused || p.paused, window: p.ownWindow ? p.window : settings.window };
}

const DOW: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function cairo(at: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", hour: "2-digit", minute: "2-digit", weekday: "short", hourCycle: "h23" })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return { minutes: Number(p.hour) * 60 + Number(p.minute), dow: DOW[p.weekday] ?? 0 };
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Inside the working hours (always true when they are off). The part after midnight belongs to the day it started. */
export function inPullWindow(w: PullWindow, at: Date): boolean {
  if (!w.enabled) return true;
  const { minutes: t, dow } = cairo(at);
  const start = toMinutes(w.start);
  const end = toMinutes(w.end);
  if (start === end) return w.days.includes(dow);
  if (start < end) return w.days.includes(dow) && t >= start && t < end;
  return (t >= start && w.days.includes(dow)) || (t < end && w.days.includes((dow + 6) % 7));
}

/** null when the refresher may pull now; otherwise why not. "Pull now" still runs when the reason is the working hours. */
export function pullBlocked(rule: ProjectPullRule, at: Date): "paused" | "outside_window" | null {
  if (rule.paused) return "paused";
  if (!inPullWindow(rule.window, at)) return "outside_window";
  return null;
}
