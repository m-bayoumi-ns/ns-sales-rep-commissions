import "server-only";
import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { dataServerConfigured, readFile, readJson, writeFile, writeJson } from "@/lib/data/data-store";

/**
 * The server-side copy of each cached Odoo read, shared by every server instance, on the data server
 * (App_Cache/ns-sales-rep-commissions/<key>.json.gz; each project keeps its own folder).
 * The data server writes the main ones (scripts/cache-server.ts, every period chosen in Settings); the site reads
 * them, and saves here the few reads the server doesn't pull (one seller's customers), for the other instances.
 * _status.json lists every copy with the time it was pulled, so a Vercel server checks one small file a minute
 * instead of each copy.
 */

const FOLDER = "App_Cache/ns-sales-rep-commissions";
const enabled = () => !process.env.VITEST && dataServerConfigured();
const fileOf = (key: string) => {
  const safe = key.replace(/[^a-zA-Z0-9._-]+/g, "_");
  // Long keys (a list of rep ids) keep a readable start and a hash of the whole key.
  return `${FOLDER}/${safe.length > 120 ? `${safe.slice(0, 80)}-${createHash("sha1").update(key).digest("hex")}` : safe}.json.gz`;
};

// JSON with Map / Set / Date kept (the cached reads are built from them).
function replacer(this: unknown, k: string, value: unknown): unknown {
  const raw = (this as Record<string, unknown>)[k];
  if (raw instanceof Map) return { __c: "M", v: [...raw.entries()] };
  if (raw instanceof Set) return { __c: "S", v: [...raw] };
  if (raw instanceof Date) return { __c: "D", v: raw.getTime() };
  if (typeof raw === "function") throw new Error("not serializable");
  return value;
}
function reviver(_k: string, value: unknown): unknown {
  if (value && typeof value === "object" && "__c" in value) {
    const t = value as { __c: string; v: unknown };
    if (t.__c === "M") return new Map(t.v as [unknown, unknown][]);
    if (t.__c === "S") return new Set(t.v as unknown[]);
    if (t.__c === "D") return new Date(t.v as number);
  }
  return value;
}

export type SharedEntry<T> = { at: number; value: T };

export const encodeShared = (key: string, at: number, value: unknown): Buffer => gzipSync(JSON.stringify({ key, at, value }, replacer), { level: 1 });
export function decodeShared<T>(key: string, bytes: Uint8Array): SharedEntry<T> | null {
  const parsed = JSON.parse(gunzipSync(bytes).toString("utf8"), reviver) as { key: string; at: number; value: T };
  return parsed.key === key && Number.isFinite(parsed.at) ? { at: parsed.at, value: parsed.value } : null;
}

/** The shared copy, or null (none, unreadable, or no data server). Never throws. */
export async function readShared<T>(key: string): Promise<SharedEntry<T> | null> {
  if (!enabled()) return null;
  try {
    const bytes = await readFile(fileOf(key));
    return bytes && decodeShared<T>(key, bytes);
  } catch (error) {
    console.error(`[cache] reading the shared copy of ${key} failed:`, error);
    return null;
  }
}

/** Saves the shared copy (best effort; never throws). */
export async function writeShared<T>(key: string, at: number, value: T): Promise<void> {
  if (!enabled()) return;
  try {
    await writeFile(fileOf(key), new Uint8Array(encodeShared(key, at, value)), "application/gzip");
  } catch (error) {
    console.error(`[cache] saving the shared copy of ${key} failed:`, error);
  }
}

/** What the data server's cache refresher wrote: when each copy was pulled and how the last round went. */
export type CacheStatus = {
  /** Last time the refresher was alive (written at least every few minutes). */
  seenAt: number;
  /** cache key → time of the copy on the server. */
  keys: Record<string, number>;
  round: { startedAt: number; finishedAt: number; seconds: number; failed: string[]; kind?: "full" | "quick" } | null;
  nextAt: number | null;
  /** Start of the last full (night) and quick (day) pull. */
  fullAt?: number;
  quickAt?: number;
};

const STATUS = `${FOLDER}/_status.json`;

export async function readCacheStatus(): Promise<CacheStatus | null> {
  if (!enabled()) return null;
  try {
    return await readJson<CacheStatus>(STATUS);
  } catch (error) {
    console.error("[cache] reading the cache status failed:", error);
    return null;
  }
}

export async function writeCacheStatus(status: CacheStatus): Promise<void> {
  await writeJson(STATUS, status);
}
