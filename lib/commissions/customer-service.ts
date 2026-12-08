import "server-only";
import { z } from "zod";
import type { AppUser } from "@/lib/auth/types";
import { addDays, currentMonth, today as todayIso } from "@/lib/finance/core";
import { type CollectionCustomer, collectionPlan, type CustomerNote, NOTE_REASONS, type SalesCustomer, salesOpportunities } from "./customer-insights";
import { getCustomerInvoices, getCustomerProducts, getCustomerReceipts, getOpenItems } from "./odoo";
import { customerNotesPath, readJson, writeJson } from "./storage";
import { loadMonthSetup, visibleReps } from "./view";

/** The Odoo salesperson behind a seller the signed-in user may see (null = not allowed / not linked). */
async function allowedRep(user: AppUser | null, repKey: string) {
  if (!user || user.mustChangePassword) return null;
  const setup = await loadMonthSetup(currentMonth());
  const rep = visibleReps(user, setup.reps).find((entry) => entry.key === String(repKey));
  return rep?.odooUserId ? { user, repId: rep.odooUserId } : null;
}

const readNotes = async (repId: number) => (await readJson<Record<string, CustomerNote>>(customerNotesPath(repId))) ?? {};

export type CollectionsInsight = { ok: true; customers: CollectionCustomer[]; asOf: string } | { ok: false };

/** The seller's customers who owe money, in the order to collect, with their notes. */
export async function collectionsInsightFor(user: AppUser | null, repKey: string): Promise<CollectionsInsight> {
  const allowed = await allowedRep(user, repKey);
  if (!allowed) return { ok: false };
  try {
    const today = todayIso();
    const [items, receipts, notes] = await Promise.all([getOpenItems(allowed.repId), getCustomerReceipts(allowed.repId, addDays(today, -365)), readNotes(allowed.repId)]);
    return { ok: true, customers: collectionPlan(items, receipts, notes, today), asOf: today };
  } catch (error) {
    console.error("[customers] collections insight failed:", error);
    return { ok: false };
  }
}

export type SalesInsight = { ok: true; opportunities: SalesCustomer[]; regulars: number; customers: number; asOf: string } | { ok: false };

/** Customers worth a visit (silent, late for their cycle, or down on last year), with what they buy. */
export async function salesInsightFor(user: AppUser | null, repKey: string): Promise<SalesInsight> {
  const allowed = await allowedRep(user, repKey);
  if (!allowed) return { ok: false };
  try {
    const today = todayIso();
    const from24 = addDays(today, -730);
    const [invoices, products24, products12, products3, items] = await Promise.all([
      getCustomerInvoices(allowed.repId, from24),
      getCustomerProducts(allowed.repId, from24),
      getCustomerProducts(allowed.repId, addDays(today, -365)),
      getCustomerProducts(allowed.repId, addDays(today, -91)),
      getOpenItems(allowed.repId),
    ]);
    const overdue60 = new Set(collectionPlan(items, [], {}, today).filter((row) => row.oldestOverdueDays > 60).map((row) => row.partnerId));
    return { ok: true, ...salesOpportunities(invoices, products24, products12, products3, overdue60, today), asOf: today };
  } catch (error) {
    console.error("[customers] sales insight failed:", error);
    return { ok: false };
  }
}

const noteInput = z.object({
  reason: z.enum(NOTE_REASONS).nullable(),
  note: z.string().trim().max(500),
  promiseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
});

/** Saves (or clears) the seller's note on one customer. */
export async function saveCustomerNoteFor(user: AppUser | null, repKey: string, partnerId: number, input: { reason: string | null; note: string; promiseDate: string | null }): Promise<{ ok: boolean; note?: CustomerNote | null }> {
  const allowed = await allowedRep(user, repKey);
  const parsed = noteInput.safeParse(input);
  const id = Number(partnerId);
  if (!allowed || !parsed.success || !Number.isInteger(id) || id <= 0) return { ok: false };
  try {
    const notes = await readNotes(allowed.repId);
    const empty = !parsed.data.reason && !parsed.data.note && !parsed.data.promiseDate;
    if (empty) delete notes[String(id)];
    else notes[String(id)] = { ...parsed.data, updatedAt: new Date().toISOString(), updatedBy: allowed.user.email };
    await writeJson(customerNotesPath(allowed.repId), notes);
    return { ok: true, note: empty ? null : notes[String(id)] };
  } catch (error) {
    console.error("[customers] save note failed:", error);
    return { ok: false };
  }
}
