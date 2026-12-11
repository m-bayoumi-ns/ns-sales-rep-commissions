"use server";

import { readSessionUser } from "@/lib/auth/dal";
import type { CustomerNote } from "./customer-insights";
import { type CollectionsInsight, collectionsInsightFor, type MonthsInsight, monthsSummaryFor, productBuyersFor, type ProductBuyers, productSearchFor, type ProductSearch, type SalesInsight, salesInsightFor, saveCustomerNoteFor } from "./customer-service";
import { getCommissionsView, type MonthClock, type RepDetail } from "./view";

export type { CollectionsInsight, MonthsInsight, ProductBuyers, ProductSearch, SalesInsight };

/** The seller's customers who owe money, in the order to collect, with their notes (website). */
export async function loadCollectionsInsight(repKey: string): Promise<CollectionsInsight> {
  return collectionsInsightFor(await readSessionUser(), repKey);
}

/** Customers worth a visit, with what they buy (website). */
export async function loadSalesInsight(repKey: string): Promise<SalesInsight> {
  return salesInsightFor(await readSessionUser(), repKey);
}

/** Saves (or clears) the seller's note on one customer (website). */
export async function saveCustomerNote(repKey: string, partnerId: number, input: { reason: string | null; note: string; promiseDate: string | null }): Promise<{ ok: boolean; note?: CustomerNote | null }> {
  return saveCustomerNoteFor(await readSessionUser(), repKey, partnerId, input);
}

/** The seller's last two months: sales, target, achievement, commission (website Sales page). */
export async function loadMonthsSummary(repKey: string): Promise<MonthsInsight> {
  return monthsSummaryFor(await readSessionUser(), repKey);
}

/** One month of the seller, on its own (the rest of the page keeps its month). */
export async function loadMonthDetail(month: string, repKey: string): Promise<{ ok: true; detail: RepDetail; clock: MonthClock } | { ok: false }> {
  const user = await readSessionUser();
  if (!user || user.mustChangePassword || !/^\d{4}-\d{2}$/.test(month)) return { ok: false };
  try {
    const view = await getCommissionsView(user, month, repKey);
    return view.detail ? { ok: true, detail: view.detail, clock: view.clock } : { ok: false };
  } catch (error) {
    console.error("[sales] month detail failed:", error);
    return { ok: false };
  }
}

/** Products the seller sold that match a name or code (website "Product buyers"). */
export async function searchSoldProducts(repKey: string, query: string): Promise<ProductSearch> {
  return productSearchFor(await readSessionUser(), repKey, query);
}

/** The seller's customers who bought a product, with their last purchase. */
export async function loadProductBuyers(repKey: string, templateId: number): Promise<ProductBuyers> {
  return productBuyersFor(await readSessionUser(), repKey, templateId);
}
