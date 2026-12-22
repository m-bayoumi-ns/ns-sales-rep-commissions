/** Shared helpers of the financial reports: months, the Odoo read cache, branch matching. */
import { after } from "next/server";
import { AsyncLocalStorage } from "node:async_hooks";
import { type CacheStatus, readCacheStatus, readShared, writeShared } from "@/lib/cache/shared";
import { cairoNow, diffDays } from "@/lib/metrics/dates";

// ---------------------------------------------------------------- months ("YYYY-MM")
export function nextMonth(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  return mon === 12 ? `${year + 1}-01` : `${year}-${String(mon + 1).padStart(2, "0")}`;
}

export function prevMonth(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  return mon === 1 ? `${year - 1}-12` : `${year}-${String(mon - 1).padStart(2, "0")}`;
}

export function monthsBetween(from: string, to: string): string[] {
  const [a, b] = from <= to ? [from, to] : [to, from];
  const out: string[] = [];
  for (let month = a; month <= b; month = nextMonth(month)) out.push(month);
  return out;
}

export function addMonths(month: string, count: number): string {
  let out = month;
  for (let i = 0; i < Math.abs(count); i++) out = count > 0 ? nextMonth(out) : prevMonth(out);
  return out;
}

/** First and last calendar day of a month: ["2026-09-01", "2026-09-30"]. */
export function monthBounds(month: string): [string, string] {
  const [year, mon] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return [`${month}-01`, `${month}-${String(last).padStart(2, "0")}`];
}

/** ISO day + n days. */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Today in Cairo, "YYYY-MM-DD" — the business day every "as of" figure uses. */
export function today(): string {
  return cairoNow().date;
}

export function currentMonth(): string {
  return today().slice(0, 7);
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  return diffDays(from, to);
}

// ---------------------------------------------------------------- Odoo reads: pulled on the data server, read here
// The data server (scripts/cache-server.ts) pulls the commission reads (each month's sales, collections, debt, the
// catalog, the reps) every period chosen in Settings and saves each one to App_Cache/ns-sales-rep-commissions/
// (lib/cache/shared.ts) with its time in _status.json. A Vercel server:
//   - keeps the copies it read in memory and reads _status.json at most once a minute; a newer copy there is read
//     in the background (the page keeps the copy it has until then);
//   - for a read the server doesn't pull (one seller's customers, product search…): uses a saved copy younger than
//     `ttlMs` (another instance's), else reads Odoo once and saves it for the others; after `ttlMs` the last copy is
//     still shown for up to `staleMs` (default: `ttlMs`) while a fresh one is read in the background;
//   - when Odoo is down or slow (no answer within WAIT_MS) and a copy exists, the last copy is shown whatever its
//     age, and Odoo is tried again at most once a minute; dataTime() gives the time of the oldest copy a page's build used.
// On the data server itself (NS_CACHE_SERVER=1) every call reads Odoo and saves the copy, once per round.
type Kept = { at: number; value: unknown; refreshing: boolean; failedAt?: number };
const store = globalThis as typeof globalThis & { __commissionsKept?: Map<string, Kept>; __cacheStatus?: { at: number; value: Promise<CacheStatus | null> } };
const kept = (store.__commissionsKept ??= new Map<string, Kept>());
const loading = new Map<string, Promise<unknown>>();
const STATUS_MS = 60_000;
/** With a copy to fall back on, a page waits this long for Odoo; after a failure Odoo is tried again after RETRY_MS. */
const WAIT_MS = 12_000;
const RETRY_MS = 60_000;

function cacheStatus(): Promise<CacheStatus | null> {
  const memo = store.__cacheStatus;
  if (memo && Date.now() - memo.at < STATUS_MS) return memo.value;
  const value = readCacheStatus();
  store.__cacheStatus = { at: Date.now(), value };
  return value;
}

export const isCacheServer = () => process.env.NS_CACHE_SERVER === "1";

/** Inside trackDataTime(): the time of the oldest copy that build was given. */
const tracking = new AsyncLocalStorage<{ oldest: number }>();
function used(at: number) {
  const seen = tracking.getStore();
  if (seen && at < seen.oldest) seen.oldest = at;
}

/** Runs a page's build, so dataTime() inside it can say when its data was read. */
export function trackDataTime<T>(build: () => Promise<T>): Promise<T> {
  return tracking.run({ oldest: Infinity }, build);
}

/** When the data a build (trackDataTime) shows was read from Odoo: its oldest copy (now if it read none). */
export function dataTime(): string {
  const oldest = tracking.getStore()?.oldest ?? Infinity;
  return new Date(Number.isFinite(oldest) ? oldest : Date.now()).toISOString();
}

/** Forgets every copy this server keeps (tests). */
export function clearCache() {
  kept.clear();
  local.clear();
  loading.clear();
  store.__cacheStatus = undefined;
}

/** Keeps the function running until `task` ends (Next's after(); outside a request it just runs). */
function background(task: Promise<unknown>) {
  try {
    after(() => task);
  } catch {
    void task;
  }
}

// ── On the data server ──
let round: Map<string, Promise<unknown>> | null = null;
let pulled: Record<string, number> = {};

/** Starts a refresh round (scripts/cache-server.ts); returns the keys pulled in it with their times when it ends. */
/**
 * A quick (day) pull re-reads only what changes during the day: a read whose copy may be this old or older (catalogs,
 * field lists, rep lists …) is taken from the copy already on the data server instead of Odoo, when there is one.
 */
const SLOW_MS = 30 * 60_000;
let quickRound = false;

export function startRound(quick = false): () => Record<string, number> {
  quickRound = quick;
  round = new Map();
  pulled = {};
  return () => {
    round = null;
    return pulled;
  };
}

function produce<T>(key: string, load: () => Promise<T>, ttlMs: number): Promise<T> {
  const memo = round?.get(key) as Promise<T> | undefined;
  if (memo) return memo;
  const value = (async () => {
    if (quickRound && ttlMs >= SLOW_MS) {
      const saved = await readShared<T>(key).catch(() => null);
      if (saved) return saved.value;
    }
    const result = await load();
    const at = Date.now();
    await writeShared(key, at, result);
    pulled[key] = at;
    return result;
  })();
  round?.set(key, value);
  return value;
}

// ── Per instance only (options.local) ──
const local = new Map<string, { at: number; value: Promise<unknown> }>();
function localCached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const hit = local.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>;
  const value = load();
  local.set(key, { at: Date.now(), value });
  value.catch(() => local.delete(key));
  if (local.size > 100) local.delete(local.keys().next().value!);
  return value;
}

// ── On Vercel ──
function remember(key: string, at: number, value: unknown, failedAt?: number) {
  kept.set(key, { at, value, refreshing: false, failedAt });
  if (kept.size > 500) kept.delete(kept.keys().next().value!);
}

const failedRecently = (hit: Kept | undefined) => hit?.failedAt != null && Date.now() - hit.failedAt < RETRY_MS;

/** Reads Odoo now and saves the copy for the other instances. */
async function pull<T>(key: string, load: () => Promise<T>): Promise<T> {
  const result = await load();
  const at = Date.now();
  remember(key, at, result);
  background(writeShared(key, at, result));
  return result;
}

/**
 * Reads Odoo now; with an older copy to fall back on (`last`), shows that copy instead when Odoo fails or gives no
 * answer within WAIT_MS (the read then goes on in the background and its copy is used once it arrives).
 */
async function pullOrLast<T>(key: string, load: () => Promise<T>, last: { at: number; value: unknown } | null): Promise<T> {
  if (!last) return pull(key, load);
  const reading = pull(key, load);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const outcome = await Promise.race([
    reading.then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    ),
    new Promise<{ slow: true }>((resolve) => {
      timer = setTimeout(() => resolve({ slow: true }), WAIT_MS);
    }),
  ]).finally(() => clearTimeout(timer));
  if ("value" in outcome) return outcome.value;
  if ("error" in outcome) console.error(`[cache] reading ${key} failed, showing the copy from ${new Date(last.at).toISOString()}:`, outcome.error);
  else background(reading.catch((error) => console.error(`[cache] reading ${key} failed:`, error)));
  remember(key, last.at, last.value, Date.now());
  return last.value as T;
}

/** The newest copy: the server's / another instance's when young enough (`maxAge`), else read Odoo and save it
 * (or, when Odoo fails or is slow, the last copy of any age). */
function fetchCopy<T>(key: string, maxAge: number, load: () => Promise<T>): Promise<T> {
  const inFlight = loading.get(key) as Promise<T> | undefined;
  if (inFlight) return inFlight;
  const value = (async () => {
    const copy = await readShared<T>(key);
    if (copy && Date.now() - copy.at < maxAge) {
      remember(key, copy.at, copy.value);
      return copy.value;
    }
    const hit = kept.get(key);
    const last = hit && (!copy || hit.at >= copy.at) ? hit : copy;
    return pullOrLast(key, load, last ?? null);
  })().finally(() => loading.delete(key));
  loading.set(key, value);
  return value;
}

/**
 * `local`: a quick read of a file people edit (the target workbook): kept per instance for `ttlMs` only, never
 * pulled by the data server or shared, so an edit shows within `ttlMs`.
 */
export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>, options: { staleMs?: number; local?: boolean } = {}): Promise<T> {
  if (options.local) return localCached(key, ttlMs, load);
  if (isCacheServer()) return produce(key, load, ttlMs);
  const value = await shared(key, ttlMs, load, options.staleMs ?? ttlMs);
  used(kept.get(key)?.at ?? Date.now());
  return value;
}

async function shared<T>(key: string, ttlMs: number, load: () => Promise<T>, staleMs: number): Promise<T> {
  const status = await cacheStatus();
  const serverAt = status?.keys[key];
  const hit = kept.get(key);
  const refresh = (maxAge: number) => {
    if (!hit || hit.refreshing || failedRecently(hit)) return;
    hit.refreshing = true;
    background(
      fetchCopy(key, maxAge, load).catch((error) => {
        hit.refreshing = false;
        console.error(`[cache] refreshing ${key} failed:`, error);
      }),
    );
  };

  if (serverAt != null) {
    // The server pulls this one: never read Odoo here while it has a copy.
    if (hit) {
      if (serverAt > hit.at) refresh(Infinity);
      return hit.value as T;
    }
    return fetchCopy(key, Infinity, load);
  }
  if (hit) {
    const age = Date.now() - hit.at;
    if (age < ttlMs) return hit.value as T;
    if (age < ttlMs + staleMs || failedRecently(hit)) {
      refresh(ttlMs);
      return hit.value as T;
    }
  }
  return fetchCopy(key, ttlMs, load);
}

export const MINUTE = 60_000;

/** The current month changes all day; closed months only change with late postings. */
export function monthTtl(month: string): number {
  return month >= currentMonth() ? 5 * MINUTE : 60 * MINUTE;
}

// ---------------------------------------------------------------- branches
/** Loose branch-name match ("فرع فيصل" = "فيصل", "Branch Nasr City" = "nasr city") — same rule as Order Stages. */
export function normalizeBranch(name: string): string {
  return name
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/^\s*(فرع|branch)\s*/u, "")
    .replace(/[\s\-_/()]+/g, "");
}

// ---------------------------------------------------------------- numbers
export const round2 = (value: number) => Math.round(value * 100) / 100;
export const sumBy = <T,>(items: T[], value: (item: T) => number) => items.reduce((total, item) => total + value(item), 0);
export const share = (part: number, whole: number) => (whole ? (100 * part) / whole : null);
