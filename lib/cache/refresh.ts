import "server-only";
import { dataServerConfigured, readJson } from "@/lib/data/data-store";
import { cleanOdooPull, ODOO_PULL_KEY, type OdooPullSettings, type ProjectPullRule, projectPullRule } from "@/lib/odoo-pull";

/**
 * When the data server pulls Odoo again for this project: the period, "Pull now", the pause and the working hours.
 * Set for every project in one place, ns-pulling-data's page "مواعيد سحب أودو" (App_Settings/odoo-pull.json);
 * the refresher (scripts/cache-server.ts) reads it every minute and Settings here only shows it.
 */
export type OdooRefresh = ProjectPullRule;
export const ODOO_PULL_PROJECT = "ns-sales-rep-commissions";
export const DEFAULT_REFRESH: OdooRefresh = projectPullRule(cleanOdooPull(null), ODOO_PULL_PROJECT);

export async function readOdooRefresh(): Promise<OdooRefresh> {
  if (!dataServerConfigured()) return DEFAULT_REFRESH;
  return projectPullRule(cleanOdooPull(await readJson<Partial<OdooPullSettings>>(ODOO_PULL_KEY)), ODOO_PULL_PROJECT);
}
