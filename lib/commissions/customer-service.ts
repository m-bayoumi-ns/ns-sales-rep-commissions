import "server-only";
import { z } from "zod";
import type { AppUser } from "@/lib/auth/types";
import { addDays, currentMonth, monthBounds, today as todayIso } from "@/lib/finance/core";
import { type CollectionCustomer, collectionPlan, type CustomerNote, type InstalmentCustomer, instalmentCustomers, NOTE_REASONS, type ProductMatch, productMatches, type SalesCustomer, salesOpportunities } from "./customer-insights";
import { type DebtMovement, getCustomerInvoices, getCustomerProducts, getCustomerReceipts, getDebtMovement, getOpenItems, getPartnerCredit, getProductBuyers, type ProductBuyerRow } from "./odoo";
import { customerNotesPath, readJson, writeJson } from "./storage";
import { availableMonths, getCommissionsView, loadMonthSetup, visibleReps } from "./view";

/** The Odoo salesperson behind a seller the signed-in user may see (null = not allowed / not linked). */
async function allowedRep(user: AppUser | null, repKey: string) {
  if (!user || user.mustChangePassword) return null;
  const setup = await loadMonthSetup(currentMonth());
  const rep = visibleReps(user, setup.reps).find((entry) => entry.key === String(repKey));
  return rep?.odooUserId ? { user, repId: rep.odooUserId } : null;
}

const readNotes = async (repId: number) => (await readJson<Record<string, CustomerNote>>(customerNotesPath(repId))) ?? {};

/** This month's debt picture: start of month + added, what was collected (and how), and what is owed today. */
export type DebtPicture = DebtMovement & {
  collected: number;
  sources: { payment: number; cheque: number; manual: number; refund: number };
  owedNow: number | null;
};

export type CollectionsInsight =
  | { ok: true; customers: CollectionCustomer[]; debt: DebtPicture | null; instalments: InstalmentCustomer[]; asOf: string }
  | { ok: false };

/**
 * The debt card always shows the current month, whatever month the seller picked on Home: the opening and added
 * debt come from Odoo, the collections and today's debt from the month's commissions view.
 */
async function debtPicture(user: AppUser, repKey: string, repId: number): Promise<DebtPicture> {
  const month = currentMonth();
  const [movement, view] = await Promise.all([getDebtMovement(repId, monthBounds(month)[0]), getCommissionsView(user, month, repKey)]);
  const detail = view.detail;
  if (!detail) throw new Error("no rep detail for the current month");
  const { payment, cheque, manual, refund } = detail.collections;
  return { ...movement, collected: detail.rep.result.collections, sources: { payment, cheque, manual, refund }, owedNow: detail.rep.receivables };
}

/** The seller's customers who owe money, in the order to collect, with their notes. */
export async function collectionsInsightFor(user: AppUser | null, repKey: string): Promise<CollectionsInsight> {
  const allowed = await allowedRep(user, repKey);
  if (!allowed) return { ok: false };
  try {
    const today = todayIso();
    const [items, receipts, notes, debt] = await Promise.all([
      getOpenItems(allowed.repId),
      getCustomerReceipts(allowed.repId, addDays(today, -365)),
      readNotes(allowed.repId),
      // The month's debt picture is a nice-to-have: the list still loads without it.
      debtPicture(allowed.user, repKey, allowed.repId).catch((error) => {
        console.error("[customers] debt movement failed:", error);
        return null;
      }),
    ]);
    const credits = await getPartnerCredit([...new Set(items.map((item) => item.partnerId))]).catch(() => []);
    return { ok: true, customers: collectionPlan(items, receipts, notes, today), debt, instalments: instalmentCustomers(items, credits, today), asOf: today };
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

export type ProductSearch = { ok: true; products: ProductMatch[] } | { ok: false };

/** Products the seller sold in the last 24 months whose name or code matches the search. */
export async function productSearchFor(user: AppUser | null, repKey: string, query: string): Promise<ProductSearch> {
  const allowed = await allowedRep(user, repKey);
  if (!allowed || query.trim().length < 2) return allowed ? { ok: true, products: [] } : { ok: false };
  try {
    const rows = await getCustomerProducts(allowed.repId, addDays(todayIso(), -730));
    return { ok: true, products: productMatches(rows, query.slice(0, 80)) };
  } catch (error) {
    console.error("[products] search failed:", error);
    return { ok: false };
  }
}

export type ProductBuyer = ProductBuyerRow & { daysSince: number | null };
export type ProductBuyers = { ok: true; buyers: ProductBuyer[] } | { ok: false };

/** The seller's customers who bought one product in the last 24 months: biggest buyers first, with their last purchase. */
export async function productBuyersFor(user: AppUser | null, repKey: string, templateId: number): Promise<ProductBuyers> {
  const allowed = await allowedRep(user, repKey);
  if (!allowed || !Number.isInteger(templateId) || templateId <= 0) return { ok: false };
  try {
    const today = todayIso();
    const rows = await getProductBuyers(allowed.repId, templateId, addDays(today, -730));
    const buyers = rows
      .filter((row) => row.amount > 0)
      .map((row) => ({ ...row, daysSince: row.lastDate ? Math.round((Date.parse(today) - Date.parse(row.lastDate)) / 86_400_000) : null }))
      .sort((a, b) => b.amount - a.amount);
    return { ok: true, buyers };
  } catch (error) {
    console.error("[products] buyers failed:", error);
    return { ok: false };
  }
}

export type MonthSummary = { month: string; closed: boolean; sales: number; target: number | null; targetToDate: number | null; achievement: number | null; commission: number };
export type MonthsInsight = { ok: true; months: MonthSummary[] } | { ok: false };

/** The seller's sales, target, achievement and commission for the last two months (newest first). */
export async function monthsSummaryFor(user: AppUser | null, repKey: string): Promise<MonthsInsight> {
  if (!user || user.mustChangePassword) return { ok: false };
  try {
    const months = (await availableMonths()).slice(0, 2);
    const out: MonthSummary[] = [];
    for (let index = 0; index < months.length; index += 4) {
      const batch = await Promise.all(
        months.slice(index, index + 4).map(async (month) => {
          const view = await getCommissionsView(user, month, repKey);
          const rep = view.reps.find((entry) => entry.key === String(repKey));
          if (!rep) return null;
          const { result } = rep;
          return { month, closed: view.clock.closed, sales: result.sales, target: result.totalTarget, targetToDate: result.totalTargetToDate, achievement: result.achievement, commission: result.total };
        }),
      );
      out.push(...batch.filter((row): row is MonthSummary => row != null));
    }
    return { ok: true, months: out };
  } catch (error) {
    console.error("[customers] months summary failed:", error);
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
