import "server-only";
import { getCollections, getReceivables, getRepCandidates, getSalesLines } from "@/lib/commissions/odoo";
import { loadMonthSetup, monthRepIds } from "@/lib/commissions/view";
import { getCatalog } from "@/lib/finance/catalog";
import { currentMonth, prevMonth } from "@/lib/finance/core";

/**
 * What the data server pulls (scripts/cache-server.ts), by the schedule set on ns-pulling-data's page "مواعيد سحب أودو":
 * the same calls the commission page makes, with every rep of the month — so each user's page and the app's feed find
 * them saved. The full (night) pull takes the catalog, the reps, the customer debt and the open and previous month;
 * the quick pulls during the day take only the open month's sales and collections (a commission line depends on how
 * much of it was paid in the month, so the month is read whole, not a day at a time). On the server every cached read inside is pulled from Odoo and saved
 * (lib/finance/core.ts produce()). One seller's customer lists are read by the site when someone opens them.
 */
export type CacheJob = { name: string; run: () => Promise<unknown>; quick?: boolean };

function monthJobs(month: string, open: boolean): CacheJob[] {
  const ids = async () => monthRepIds((await loadMonthSetup(month)).reps);
  return [
    { name: `sales ${month}`, run: async () => getSalesLines(month, await ids()), quick: open },
    { name: `collections ${month}`, run: async () => getCollections(month, await ids()), quick: open },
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
