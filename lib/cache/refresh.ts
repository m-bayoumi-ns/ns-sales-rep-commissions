import "server-only";
import { dataServerConfigured, readJson, writeJson } from "@/lib/data/data-store";

/**
 * How often the data server pulls Odoo again (chosen by admins in Settings). The pull runs on the server
 * (scripts/cache-server.ts), not on Vercel: the site reads the copies the server saved (lib/finance/core.ts cached()).
 * `refreshedAt` ("Pull now") makes the server pull everything again within a minute.
 */
export type OdooRefresh = { hours: number; refreshedAt: string | null };
export const MIN_REFRESH_HOURS = 0.25;
export const MAX_REFRESH_HOURS = 168;
export const DEFAULT_REFRESH: OdooRefresh = { hours: 0.5, refreshedAt: null };

const KEY = `${process.env.COMMISSIONS_FOLDER || "ns-sales-rep-commissions"}/odoo-refresh.json`;

function clean(raw: Partial<OdooRefresh> | null): OdooRefresh {
  if (!raw) return DEFAULT_REFRESH;
  const hours = typeof raw.hours === "number" && Number.isFinite(raw.hours) ? Math.min(MAX_REFRESH_HOURS, Math.max(MIN_REFRESH_HOURS, raw.hours)) : DEFAULT_REFRESH.hours;
  const refreshedAt = typeof raw.refreshedAt === "string" && !Number.isNaN(Date.parse(raw.refreshedAt)) ? raw.refreshedAt : null;
  return { hours, refreshedAt };
}

export async function readOdooRefresh(): Promise<OdooRefresh> {
  if (!dataServerConfigured()) return DEFAULT_REFRESH;
  return clean(await readJson<Partial<OdooRefresh>>(KEY));
}

export async function writeOdooRefresh(change: (current: OdooRefresh) => OdooRefresh): Promise<OdooRefresh> {
  const next = clean(change(await readOdooRefresh()));
  await writeJson(KEY, next);
  return next;
}
