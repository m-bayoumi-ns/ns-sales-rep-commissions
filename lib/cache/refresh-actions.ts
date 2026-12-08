"use server";

import { after } from "next/server";
import { z } from "zod";
import { logActivity } from "@/lib/activity";
import { readSessionUser } from "@/lib/auth/dal";
import { isAdmin } from "@/lib/auth/permissions";
import { MAX_REFRESH_HOURS, MIN_REFRESH_HOURS, type OdooRefresh, writeOdooRefresh } from "./refresh";

export type OdooRefreshResult = { ok: true; refresh: OdooRefresh } | { ok: false; error: "auth" | "forbidden" | "invalid" | "failed" };

async function superAdmin() {
  const user = await readSessionUser();
  if (!user || !user.active) return { ok: false as const, error: "auth" as const };
  if (!isAdmin(user)) return { ok: false as const, error: "forbidden" as const };
  return { ok: true as const, user };
}

const schema = z.object({ hours: z.number().min(MIN_REFRESH_HOURS).max(MAX_REFRESH_HOURS) });

/** Admins choose how often the data server pulls Odoo again. */
export async function setOdooRefreshAction(input: unknown): Promise<OdooRefreshResult> {
  const who = await superAdmin();
  if (!who.ok) return { ok: false, error: who.error };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  try {
    const refresh = await writeOdooRefresh((current) => ({ ...current, ...parsed.data }));
    after(() => logActivity({ action: "odoo_refresh", userId: who.user.id, email: who.user.email, details: { hours: refresh.hours } }));
    return { ok: true, refresh };
  } catch (error) {
    console.error("[odoo] save refresh setting failed:", error);
    return { ok: false, error: "failed" };
  }
}

/** "Pull now": the data server pulls everything again within a minute; the pages take the new copies once saved. */
export async function pullOdooNowAction(): Promise<OdooRefreshResult> {
  const who = await superAdmin();
  if (!who.ok) return { ok: false, error: who.error };
  try {
    const refresh = await writeOdooRefresh((current) => ({ ...current, refreshedAt: new Date().toISOString() }));
    after(() => logActivity({ action: "odoo_refresh", userId: who.user.id, email: who.user.email, details: { pullNow: refresh.refreshedAt } }));
    return { ok: true, refresh };
  } catch (error) {
    console.error("[odoo] pull now failed:", error);
    return { ok: false, error: "failed" };
  }
}
