/**
 * Guidance for a seller from their customers' history — pure functions (tested in tests/customer-insights.test.ts).
 *
 * Collections: who owes what, how late, and in which order to collect.
 *   - Overdue = open invoice amounts past their due date (capped by what the customer owes in total, so
 *     unused credits / payments on account are taken into account).
 *   - Priority score = Σ overdue amount × age weight: 1–30 days ×1, 31–60 ×1.5, 61–90 ×2, over 90 ×3.
 *     A promised payment date still ahead lowers the score (×0.5) until that day; a promise that has
 *     passed raises it (×1.5).
 *   - Level: "urgent" = overdue more than 60 days, or among the top fifth of the scores; "follow" = some
 *     amount is overdue; "notDue" = owes but nothing is past due yet.
 *
 * Sales: which of the seller's customers to visit, and what to offer them.
 *   - From 24 months of the seller's invoices: sales in the last 12 months vs the 12 before, the months
 *     with purchases, the last purchase date and the buying cycle (average days between purchases).
 *   - "Active" customer (judged on the last 12 months only): bought in 4+ of those months, or 3+ times in them
 *     every ≤ 90 days on average — and bought within the last 90 days. No purchase for over 90 days = not active.
 *   - Signals: no purchase for over 60 days; late for their own cycle (1.5× their usual gap); yearly drop
 *     (last 12 months at least 20 % below the 12 before).
 *   - Opportunity value = the bigger of the yearly drop (EGP) and the purchases missed since their last
 *     one (average month × months beyond their cycle, at most 6). Score = value, ×1.5 for a regular
 *     customer; ×0.3 when they have debt overdue over 60 days ("collect first" — don't add more credit).
 *   - Products: their top products in the last 12 months, and products they bought in the 24 months
 *     but not at all in the last 3 ("stopped buying").
 */

export const DAY_MS = 86_400_000;

export type CustomerNote = {
  reason: NoteReason | null;
  note: string;
  /** Promised / expected payment date (YYYY-MM-DD). */
  promiseDate: string | null;
  updatedAt: string;
  updatedBy: string | null;
};
export const NOTE_REASONS = ["promised", "cheque", "dispute", "cashFlow", "unreachable", "other"] as const;
export type NoteReason = (typeof NOTE_REASONS)[number];

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
const round = (value: number) => Math.round(value * 100) / 100;

// ---------------------------------------------------------------- collections
export type AgingBuckets = { notDue: number; d30: number; d60: number; d90: number; over90: number };
export type CollectionLevel = "urgent" | "follow" | "notDue";

export type CollectionCustomer = {
  partnerId: number;
  name: string;
  /** Owed in total today (open invoices − unused credits). */
  owed: number;
  overdue: number;
  /** Days since the oldest overdue invoice fell due. */
  oldestOverdueDays: number;
  aging: AgingBuckets;
  openInvoices: number;
  lastReceipt: { date: string; amount: number } | null;
  /** Received from them in the last 90 days. */
  received90: number;
  score: number;
  level: CollectionLevel;
  note: CustomerNote | null;
  /** The promised date has passed and the amount is still overdue. */
  brokenPromise: boolean;
};

const ageWeight = (days: number) => (days > 90 ? 3 : days > 60 ? 2 : days > 30 ? 1.5 : 1);

export function collectionPlan(
  items: { partnerId: number; partnerName: string; date: string; due: string; residual: number }[],
  receipts: { partnerId: number; date: string; amount: number }[],
  notes: Record<string, CustomerNote>,
  today: string,
): CollectionCustomer[] {
  const byPartner = Map.groupBy(items, (item) => item.partnerId);
  const receiptsBy = Map.groupBy(receipts, (row) => row.partnerId);
  const out: CollectionCustomer[] = [];
  for (const [partnerId, rows] of byPartner) {
    const owed = round(rows.reduce((sum, row) => sum + row.residual, 0));
    if (owed < 1) continue;
    // Credits not yet matched to an invoice settle the oldest invoices first.
    let credit = -rows.filter((row) => row.residual < 0).reduce((sum, row) => sum + row.residual, 0);
    const invoices = rows.filter((row) => row.residual > 0).sort((a, b) => a.due.localeCompare(b.due));
    const aging: AgingBuckets = { notDue: 0, d30: 0, d60: 0, d90: 0, over90: 0 };
    let overdue = 0;
    let weighted = 0;
    let oldest = 0;
    for (const invoice of invoices) {
      const used = Math.min(credit, invoice.residual);
      credit -= used;
      const left = invoice.residual - used;
      if (left < 0.5) continue;
      const late = daysBetween(invoice.due, today);
      if (late <= 0) {
        aging.notDue += left;
        continue;
      }
      overdue += left;
      weighted += left * ageWeight(late);
      oldest = Math.max(oldest, late);
      if (late > 90) aging.over90 += left;
      else if (late > 60) aging.d90 += left;
      else if (late > 30) aging.d60 += left;
      else aging.d30 += left;
    }
    const own = (receiptsBy.get(partnerId) ?? []).sort((a, b) => b.date.localeCompare(a.date));
    const note = notes[String(partnerId)] ?? null;
    const promiseAhead = note?.promiseDate != null && note.promiseDate >= today;
    const brokenPromise = note?.promiseDate != null && note.promiseDate < today && overdue > 0;
    const score = round(weighted * (promiseAhead ? 0.5 : brokenPromise ? 1.5 : 1));
    out.push({
      partnerId,
      name: rows[0].partnerName,
      owed,
      overdue: round(overdue),
      oldestOverdueDays: oldest,
      aging: { notDue: round(aging.notDue), d30: round(aging.d30), d60: round(aging.d60), d90: round(aging.d90), over90: round(aging.over90) },
      openInvoices: invoices.length,
      lastReceipt: own[0] ? { date: own[0].date, amount: round(own[0].amount) } : null,
      received90: round(own.filter((row) => daysBetween(row.date, today) <= 90).reduce((sum, row) => sum + row.amount, 0)),
      score,
      level: overdue > 0 ? "follow" : "notDue",
      note,
      brokenPromise,
    });
  }
  out.sort((a, b) => b.score - a.score || b.owed - a.owed);
  const scored = out.filter((row) => row.score > 0);
  const cutoff = scored.length ? scored[Math.max(0, Math.ceil(scored.length / 5) - 1)].score : Infinity;
  for (const row of out) {
    if (row.overdue > 0 && (row.oldestOverdueDays > 60 || row.score >= cutoff)) row.level = "urgent";
  }
  return out;
}

// ---------------------------------------------------------------- instalments
export type Instalment = { due: string; amount: number; lateDays: number };
export type InstalmentPlan = { ref: string; date: string; instalments: Instalment[] };
export type InstalmentCustomer = {
  partnerId: number;
  name: string;
  paymentTerm: string | null;
  creditLimit: number | null;
  owed: number;
  /** Owed ÷ credit limit, %. */
  limitUsedPct: number | null;
  plans: InstalmentPlan[];
  next: { due: string; amount: number } | null;
  lateInstalments: number;
  lateAmount: number;
};

const INSTALMENT_TERM = /قسط|اقساط|أقساط|تقسيط|instal/i;

/**
 * Customers on internal instalments: an open invoice split into several due dates (an instalment payment term),
 * or a payment term named as instalments. Each with what's left of every plan, the next instalment, late ones,
 * and how much of their credit limit they use.
 */
export function instalmentCustomers(
  items: { partnerId: number; partnerName: string; ref: string; date: string; due: string; residual: number }[],
  credits: { partnerId: number; creditLimit: number | null; paymentTerm: string | null }[],
  today: string,
): InstalmentCustomer[] {
  const creditBy = new Map(credits.map((row) => [row.partnerId, row]));
  const out: InstalmentCustomer[] = [];
  for (const [partnerId, rows] of Map.groupBy(items, (item) => item.partnerId)) {
    const owed = round(rows.reduce((sum, row) => sum + row.residual, 0));
    if (owed < 1) continue;
    const credit = creditBy.get(partnerId);
    const open = rows.filter((row) => row.residual > 0.5);
    const byRef = [...Map.groupBy(open, (row) => row.ref || `#${row.date}`).entries()];
    const split = byRef.filter(([, lines]) => new Set(lines.map((line) => line.due)).size > 1);
    const namedTerm = credit?.paymentTerm != null && INSTALMENT_TERM.test(credit.paymentTerm);
    if (!split.length && !namedTerm) continue;
    const plans = (split.length ? split : byRef)
      .map(([ref, lines]) => ({
        ref,
        date: lines[0].date,
        instalments: lines
          .sort((a, b) => a.due.localeCompare(b.due))
          .map((line) => ({ due: line.due, amount: round(line.residual), lateDays: Math.max(0, daysBetween(line.due, today)) })),
      }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const all = plans.flatMap((plan) => plan.instalments);
    const late = all.filter((row) => row.lateDays > 0);
    const upcoming = all.filter((row) => row.lateDays === 0).sort((a, b) => a.due.localeCompare(b.due))[0] ?? null;
    out.push({
      partnerId,
      name: rows[0].partnerName,
      paymentTerm: credit?.paymentTerm ?? null,
      creditLimit: credit?.creditLimit ?? null,
      owed,
      limitUsedPct: credit?.creditLimit ? round((owed / credit.creditLimit) * 100) : null,
      plans,
      next: upcoming ? { due: upcoming.due, amount: upcoming.amount } : null,
      lateInstalments: late.length,
      lateAmount: round(late.reduce((sum, row) => sum + row.amount, 0)),
    });
  }
  return out.sort((a, b) => b.lateAmount - a.lateAmount || b.owed - a.owed);
}

// ---------------------------------------------------------------- sales
export type ProductPick = { templateId: number; name: string; code: string | null; amount: number; share: number };
export type SalesSignal = "silent" | "lateForCycle" | "yearlyDrop";

export type SalesCustomer = {
  partnerId: number;
  name: string;
  /** Bought this year so far (1 January → today). */
  thisYear: number;
  /** Bought last year over the same months (1 January → the same day last year). */
  lastYear: number;
  /** Months those two periods cover (the same for both), e.g. 11.3 on 10 December. */
  months: number;
  /** Monthly averages: thisYear ÷ months and lastYear ÷ months. */
  avgThisYear: number;
  avgLastYear: number;
  /** thisYear vs lastYear (same months), % (null without purchases last year). */
  change: number | null;
  activeMonths12: number;
  lastPurchase: string;
  daysSince: number;
  /** Average days between purchases (null with fewer than 2 purchases). */
  cycleDays: number | null;
  regular: boolean;
  signals: SalesSignal[];
  /** Estimated EGP of business to win back. */
  value: number;
  score: number;
  /** Has debt overdue more than 60 days: collect before selling more on credit. */
  collectFirst: boolean;
  topProducts: ProductPick[];
  stoppedProducts: ProductPick[];
};

export function salesOpportunities(
  invoices: { partnerId: number; partnerName: string; date: string; amount: number }[],
  products24: { partnerId: number; templateId: number; productName: string; code: string | null; amount: number }[],
  products12: { partnerId: number; templateId: number; productName: string; code: string | null; amount: number }[],
  products3: { partnerId: number; templateId: number; amount: number }[],
  overdue60: Set<number>,
  today: string,
): { opportunities: SalesCustomer[]; regulars: number; customers: number } {
  const year = (offset: number) => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCFullYear(date.getUTCFullYear() - offset);
    return date.toISOString().slice(0, 10);
  };
  const oneYearAgo = year(1);
  // The two years are compared over the same months: 1 January → today, and the same stretch last year.
  const thisYearStart = `${today.slice(0, 4)}-01-01`;
  const lastYearStart = `${Number(today.slice(0, 4)) - 1}-01-01`;
  const todayDate = new Date(`${today}T00:00:00Z`);
  const monthDays = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth() + 1, 0)).getUTCDate();
  const months = Math.round((todayDate.getUTCMonth() + todayDate.getUTCDate() / monthDays) * 10) / 10;
  const byPartner = Map.groupBy(invoices, (row) => row.partnerId);
  const p24 = Map.groupBy(products24, (row) => row.partnerId);
  const p12 = Map.groupBy(products12, (row) => row.partnerId);
  const recent = new Set(products3.filter((row) => row.amount > 0).map((row) => `${row.partnerId}:${row.templateId}`));
  const all: SalesCustomer[] = [];
  for (const [partnerId, rows] of byPartner) {
    const sales = rows.filter((row) => row.amount > 0).sort((a, b) => a.date.localeCompare(b.date));
    if (!sales.length) continue;
    const thisYear = round(rows.filter((row) => row.date >= thisYearStart && row.date <= today).reduce((sum, row) => sum + row.amount, 0));
    const lastYear = round(rows.filter((row) => row.date >= lastYearStart && row.date <= oneYearAgo).reduce((sum, row) => sum + row.amount, 0));
    const avgThisYear = months > 0 ? round(thisYear / months) : 0;
    const avgLastYear = months > 0 ? round(lastYear / months) : 0;
    const days = [...new Set(sales.map((row) => row.date))];
    const gaps = days.slice(1).map((day, index) => daysBetween(days[index], day));
    const cycleDays = gaps.length ? Math.round(gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length) : null;
    const activeMonths12 = new Set(sales.filter((row) => row.date > oneYearAgo).map((row) => row.date.slice(0, 7))).size;
    const lastPurchase = days[days.length - 1];
    const daysSince = daysBetween(lastPurchase, today);
    const days12 = days.filter((day) => day > oneYearAgo);
    const gaps12 = days12.slice(1).map((day, index) => daysBetween(days12[index], day));
    const cycle12 = gaps12.length ? gaps12.reduce((sum, gap) => sum + gap, 0) / gaps12.length : null;
    // Active = buys often in the last 12 months AND has bought in the last 90 days.
    const regular = daysSince <= 90 && (activeMonths12 >= 4 || (days12.length >= 3 && cycle12 != null && cycle12 <= 90));
    const signals: SalesSignal[] = [];
    if (daysSince > 60) signals.push("silent");
    if (cycleDays != null && daysSince > cycleDays * 1.5 && daysSince > 30) signals.push("lateForCycle");
    const change = lastYear > 0 ? round(((thisYear - lastYear) / lastYear) * 100) : null;
    if (change != null && change <= -20) signals.push("yearlyDrop");
    const monthly = (avgThisYear + avgLastYear) / 2;
    const monthsLate = Math.min(6, Math.max(0, (daysSince - (cycleDays ?? 30)) / 30));
    const value = round(Math.max(lastYear - thisYear, monthly * monthsLate, 0));
    const collectFirst = overdue60.has(partnerId);
    const score = round(value * (regular ? 1.5 : 1) * (collectFirst ? 0.3 : 1));
    const top = (p12.get(partnerId) ?? []).filter((row) => row.amount > 0).sort((a, b) => b.amount - a.amount);
    const topTotal = top.reduce((sum, row) => sum + row.amount, 0);
    const pick = (row: { templateId: number; productName: string; code: string | null; amount: number }, total: number): ProductPick => ({
      templateId: row.templateId,
      name: row.productName,
      code: row.code,
      amount: round(row.amount),
      share: total > 0 ? round((row.amount / total) * 100) : 0,
    });
    const history = (p24.get(partnerId) ?? []).filter((row) => row.amount > 0);
    const historyTotal = history.reduce((sum, row) => sum + row.amount, 0);
    const stopped = history.filter((row) => !recent.has(`${partnerId}:${row.templateId}`)).sort((a, b) => b.amount - a.amount);
    all.push({
      partnerId,
      name: sales[sales.length - 1].partnerName || rows[0].partnerName,
      thisYear,
      lastYear,
      months,
      avgThisYear,
      avgLastYear,
      change,
      activeMonths12,
      lastPurchase,
      daysSince,
      cycleDays,
      regular,
      signals,
      value,
      score,
      collectFirst,
      topProducts: top.slice(0, 5).map((row) => pick(row, topTotal)),
      stoppedProducts: stopped.slice(0, 5).map((row) => pick(row, historyTotal)),
    });
  }
  const opportunities = all.filter((row) => row.signals.length > 0 && row.value > 0).sort((a, b) => b.score - a.score || b.value - a.value);
  return { opportunities, regulars: all.filter((row) => row.regular).length, customers: all.length };
}

// ---------------------------------------------------------------- product → its buyers
export type ProductMatch = { templateId: number; name: string; code: string | null; customers: number; amount: number; qty: number };

/** Arabic-friendly matching: no diacritics / tatweel, أ إ آ → ا, ى → ي, ة → ه, case-insensitive. */
export function normalizeSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .trim();
}

/** The products the rep sold whose name or code matches `query` (every word), biggest sellers first, up to 30. */
export function productMatches(rows: { partnerId: number; templateId: number; productName: string; code: string | null; amount: number; qty: number }[], query: string): ProductMatch[] {
  const words = normalizeSearch(query).split(" ").filter(Boolean);
  if (!words.length) return [];
  const byTemplate = new Map<number, ProductMatch & { buyers: Set<number> }>();
  for (const row of rows) {
    // Odoo's display name repeats the code ("[001000] Name"): the code is shown on its own.
    const name = row.productName.replace(/^\[[^\]]*\]\s*/, "") || row.productName;
    const entry = byTemplate.get(row.templateId) ?? { templateId: row.templateId, name, code: row.code, customers: 0, amount: 0, qty: 0, buyers: new Set<number>() };
    entry.amount += row.amount;
    entry.qty += row.qty;
    if (row.amount > 0) entry.buyers.add(row.partnerId);
    byTemplate.set(row.templateId, entry);
  }
  return [...byTemplate.values()]
    .filter((entry) => {
      const text = normalizeSearch(`${entry.name} ${entry.code ?? ""}`);
      return words.every((word) => text.includes(word));
    })
    .map(({ buyers, ...entry }) => ({ ...entry, customers: buyers.size, amount: round(entry.amount), qty: round(entry.qty) }))
    .filter((entry) => entry.customers > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 30);
}
