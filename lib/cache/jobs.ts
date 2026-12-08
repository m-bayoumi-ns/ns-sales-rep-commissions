import "server-only";
import { getCollections, getReceivables, getRepCandidates, getSalesLines } from "@/lib/commissions/odoo";
import { loadMonthSetup, monthRepIds } from "@/lib/commissions/view";
import { getCatalog } from "@/lib/finance/catalog";
import { currentMonth, prevMonth } from "@/lib/finance/core";

/**
 * What the data server pulls each round (scripts/cache-server.ts): the same calls the commission page makes, for the
 * open month and the month before it (late postings), with every rep of the month — so each user's page and the
 * app's feed find them saved. On the server every cached read inside is pulled from Odoo and saved
 * (lib/finance/core.ts produce()). One seller's customer lists are read by the site when someone opens them.
 */
export type CacheJob = { name: string; run: () => Promise<unknown> };

function monthJobs(month: string, open: boolean): CacheJob[] {
  const ids = async () => monthRepIds((await loadMonthSetup(month)).reps);
  return [
    { name: `sales ${month}`, run: async () => getSalesLines(month, await ids()) },
    { name: `collections ${month}`, run: async () => getCollections(month, await ids()) },
    ...(open ? [{ name: "customer debt", run: async () => getReceivables(await ids()) }] : []),
  ];
}

export function cacheJobs(): CacheJob[] {
  const month = currentMonth();
  return [
    { name: "catalog", run: () => getCatalog() },
    { name: "reps", run: () => getRepCandidates() },
    ...monthJobs(month, true),
    ...monthJobs(prevMonth(month), false),
  ];
}
