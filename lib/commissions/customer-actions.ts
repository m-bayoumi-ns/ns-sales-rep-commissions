"use server";

import { readSessionUser } from "@/lib/auth/dal";
import type { CustomerNote } from "./customer-insights";
import { type CollectionsInsight, collectionsInsightFor, type SalesInsight, salesInsightFor, saveCustomerNoteFor } from "./customer-service";

export type { CollectionsInsight, SalesInsight };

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
