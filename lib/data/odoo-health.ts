import "server-only";
import { readJson } from "@/lib/data/data-store";

/**
 * Is Odoo answering? Written every 5 minutes on the data server (ns-pulling-data agent/runtime/odoo_health.py):
 * App_Settings/odoo-health.json. While Odoo is down the pages keep showing their last copies, and say when the data
 * was last updated. Read at most once a minute; unknown (no file, or not checked for 30 minutes) shows nothing.
 */
export type OdooHealth = { ok: boolean; checkedAt: string | null; lastOkAt: string | null; downSince: string | null };

const KEY = "App_Settings/odoo-health.json";
const READ_EVERY_MS = 60_000;
const UNKNOWN_AFTER_MS = 30 * 60_000;
const memo = globalThis as typeof globalThis & { __odooHealth?: { at: number; value: OdooHealth | null } };

export async function readOdooHealth(): Promise<OdooHealth | null> {
  const hit = memo.__odooHealth;
  if (hit && Date.now() - hit.at < READ_EVERY_MS) return hit.value;
  let value: OdooHealth | null = hit?.value ?? null;
  try {
    const file = await readJson<OdooHealth>(KEY);
    value = file && file.checkedAt && Date.now() - Date.parse(file.checkedAt) < UNKNOWN_AFTER_MS ? file : null;
  } catch (error) {
    console.warn("[odoo-health] not read:", error instanceof Error ? error.message : error);
  }
  memo.__odooHealth = { at: Date.now(), value };
  return value;
}
