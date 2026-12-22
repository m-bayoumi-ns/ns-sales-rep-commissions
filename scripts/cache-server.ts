/**
 * =====================================================================
 *  ns-sales-rep-commissions cache refresher — runs on the data server, not on Vercel
 * ---------------------------------------------------------------------
 *  Built into one file by `npm run build:cache-server` (dist/cache-server.mjs) and run in the
 *  ns-commissions-cache container next to the data server (deploy/install-cache-server.sh).
 *  Needs ODOO_* (read-only use) and DATA_S3_* in its environment, and NS_CACHE_SERVER=1.
 *
 *  Every minute:
 *   - reads its pull schedule (App_Settings/odoo-pull.json, set on ns-pulling-data's page "مواعيد سحب أودو"):
 *     the quick pull times by day, the full pull at night, "Pull now", paused (lib/odoo-pull.ts duePull);
 *   - full pull: every job; quick pull: only the jobs marked quick (today's data);
 *   - tries jobs that failed again every 5 minutes;
 *   - writes App_Cache/ns-sales-rep-commissions/_status.json: the time of every copy (the site checks it) and the
 *     last round.
 *  The site reads the copies (lib/finance/core.ts cached()), so Vercel no longer spends time pulling Odoo.
 * =====================================================================
 */
import { cacheJobs, type CacheJob } from "@/lib/cache/jobs";
import { DEFAULT_REFRESH, type OdooRefresh, readOdooRefresh } from "@/lib/cache/refresh";
import { duePull, nextPulls } from "@/lib/odoo-pull";
import { type CacheStatus, readCacheStatus, writeCacheStatus } from "@/lib/cache/shared";
import { listFiles, removeFiles } from "@/lib/data/data-store";
import { startRound } from "@/lib/finance/core";

const TICK_MS = 60_000;
/** Status is written at least this often, so Settings can show the refresher is alive. */
const ALIVE_MS = 5 * 60_000;
/** Copies not pulled again for this long (old sales windows) are deleted. */
const KEEP_MS = 3 * 86_400_000;
/** Jobs that failed are tried again after this long (not a whole period later). */
const RETRY_MS = 5 * 60_000;
const FOLDER = "App_Cache/ns-sales-rep-commissions/";

const log = (...parts: unknown[]) => console.log(new Date().toISOString(), ...parts);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function runJobs(jobs: CacheJob[], quick = false) {
  const finish = startRound(quick);
  const startedAt = Date.now();
  const failed: string[] = [];
  for (const job of jobs) {
    const t = Date.now();
    try {
      await job.run();
      log(`  ${job.name}: ${((Date.now() - t) / 1000).toFixed(1)} s`);
    } catch (error) {
      failed.push(job.name);
      log(`  ${job.name} FAILED:`, error instanceof Error ? error.message : error);
    }
  }
  const keys = finish();
  return { keys, round: { startedAt, finishedAt: Date.now(), seconds: Math.round((Date.now() - startedAt) / 1000), failed } };
}

async function prune(status: CacheStatus) {
  const cutoff = Date.now() - KEEP_MS;
  for (const [key, at] of Object.entries(status.keys)) if (at < cutoff) delete status.keys[key];
  const old = (await listFiles(FOLDER)).filter((f) => !f.key.endsWith("/_status.json") && f.lastModified && f.lastModified.getTime() < cutoff);
  if (old.length) {
    await removeFiles(old.map((f) => f.key));
    log(`deleted ${old.length} old cache files`);
  }
}

async function main() {
  if (process.env.NS_CACHE_SERVER !== "1") throw new Error("Set NS_CACHE_SERVER=1 (this process pulls Odoo and saves the shared cache).");
  log("ns-sales-rep-commissions cache refresher started");
  const status: CacheStatus = (await readCacheStatus().catch(() => null)) ?? { seenAt: 0, keys: {}, round: null, nextAt: null };
  status.keys ??= {};
  let settings: OdooRefresh = DEFAULT_REFRESH;
  let lastWrite = 0;
  let lastRetry = 0;

  for (;;) {
    try {
      settings = await readOdooRefresh().catch(() => settings);
      const last = status.round;
      const due = duePull(settings, { fullAt: status.fullAt ?? null, quickAt: status.quickAt ?? null }, Date.now());

      let changed = false;
      if (due) {
        log(`${due.kind} pull (${due.reason})`);
        const jobs = cacheJobs();
        const result = await runJobs(due.kind === "full" ? jobs : jobs.filter((job) => job.quick), due.kind === "quick");
        if (due.kind === "full") status.fullAt = result.round.startedAt;
        else status.quickAt = result.round.startedAt;
        Object.assign(status.keys, result.keys);
        status.round = { ...result.round, kind: due.kind };
        log(`${due.kind} pull done in ${result.round.seconds} s${result.round.failed.length ? `, failed: ${result.round.failed.join(", ")}` : ""}`);
        await prune(status).catch((error) => log("prune failed:", error));
        changed = true;
      } else if (!settings.paused && last?.failed.length && Date.now() - Math.max(last.finishedAt, lastRetry) >= RETRY_MS) {
        lastRetry = Date.now();
        log(`retrying: ${last.failed.join(", ")}`);
        const result = await runJobs((cacheJobs()).filter((job) => last.failed.includes(job.name)));
        Object.assign(status.keys, result.keys);
        last.failed = result.round.failed;
        changed = true;
      }

      const next = nextPulls(settings, Date.now());
      status.nextAt = next ? Math.min(next.full, next.quick ?? Infinity) : null;
      if (changed || Date.now() - lastWrite >= ALIVE_MS) {
        status.seenAt = Date.now();
        await writeCacheStatus(status);
        lastWrite = Date.now();
      }
    } catch (error) {
      log("tick failed:", error);
    }
    await sleep(TICK_MS);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
