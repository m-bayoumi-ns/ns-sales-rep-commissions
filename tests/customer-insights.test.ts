import { describe, expect, it } from "vitest";
import { collectionPlan, instalmentCustomers, productMatches, salesOpportunities } from "@/lib/commissions/customer-insights";

const today = "2026-12-08";

describe("collection plan", () => {
  const items = [
    { partnerId: 1, partnerName: "A", date: "2026-08-01", due: "2026-08-31", residual: 100_000 }, // 99 days late
    { partnerId: 1, partnerName: "A", date: "2026-11-20", due: "2026-12-20", residual: 50_000 }, // not due
    { partnerId: 2, partnerName: "B", date: "2026-11-01", due: "2026-11-20", residual: 80_000 }, // 18 days
    { partnerId: 2, partnerName: "B", date: "2026-11-25", due: "2026-11-25", residual: -30_000 }, // unused credit
    { partnerId: 3, partnerName: "C", date: "2026-12-01", due: "2027-01-01", residual: 20_000 }, // not due
    { partnerId: 4, partnerName: "D", date: "2026-10-01", due: "2026-10-31", residual: 10_000 }, // 38 days
  ];
  const receipts = [{ partnerId: 2, date: "2026-11-30", amount: 40_000 }];

  it("ranks by overdue amount weighted by age, after unused credits", () => {
    const plan = collectionPlan(items, receipts, {}, today);
    expect(plan.map((row) => row.partnerId)).toEqual([1, 2, 4, 3]);
    const a = plan[0];
    expect(a.owed).toBe(150_000);
    expect(a.overdue).toBe(100_000);
    expect(a.oldestOverdueDays).toBe(99);
    expect(a.aging.over90).toBe(100_000);
    expect(a.aging.notDue).toBe(50_000);
    expect(a.score).toBe(300_000);
    expect(a.level).toBe("urgent");
    const b = plan[1];
    expect(b.owed).toBe(50_000);
    expect(b.overdue).toBe(50_000); // 80,000 − the 30,000 credit
    expect(b.lastReceipt).toEqual({ date: "2026-11-30", amount: 40_000 });
    expect(plan.find((row) => row.partnerId === 3)?.level).toBe("notDue");
  });

  it("a promise ahead lowers the priority; a broken promise raises it", () => {
    const note = (promiseDate: string) => ({ reason: "promised" as const, note: "", promiseDate, updatedAt: today, updatedBy: null });
    expect(collectionPlan(items, [], { "1": note("2026-12-15") }, today)[0].partnerId).toBe(1);
    const ahead = collectionPlan(items, [], { "1": note("2026-12-15") }, today).find((row) => row.partnerId === 1)!;
    expect(ahead.score).toBe(150_000);
    const broken = collectionPlan(items, [], { "1": note("2026-12-01") }, today).find((row) => row.partnerId === 1)!;
    expect(broken.brokenPromise).toBe(true);
    expect(broken.score).toBe(450_000);
  });
});

describe("sales opportunities", () => {
  const monthly = (partnerId: number, name: string, from: string, months: number, amount: number, step = 1) =>
    Array.from({ length: months }, (_, index) => {
      const date = new Date(`${from}T00:00:00Z`);
      date.setUTCMonth(date.getUTCMonth() + index * step);
      return { partnerId, partnerName: name, date: date.toISOString().slice(0, 10), amount };
    });

  it("flags a frequent buyer who went silent (no longer active), with what to offer", () => {
    // Bought every month from Dec 2024 to Aug 2026, then nothing.
    const invoices = [...monthly(1, "Regular", "2024-12-10", 21, 50_000), ...monthly(2, "Steady", "2024-12-15", 24, 20_000)];
    const products24 = [
      { partnerId: 1, templateId: 10, productName: "Fabric X", code: "X", amount: 700_000 },
      { partnerId: 1, templateId: 11, productName: "Fabric Y", code: "Y", amount: 350_000 },
    ];
    const products12 = [{ partnerId: 1, templateId: 10, productName: "Fabric X", code: "X", amount: 300_000 }];
    const result = salesOpportunities(invoices, products24, products12, [], new Set(), today);
    expect(result.customers).toBe(2);
    const silent = result.opportunities.find((row) => row.partnerId === 1)!;
    expect(silent.regular).toBe(false); // last purchase over 90 days ago
    expect(silent.signals).toContain("silent");
    expect(silent.signals).toContain("lateForCycle");
    expect(silent.cycleDays).toBeGreaterThan(28);
    expect(silent.topProducts[0].name).toBe("Fabric X");
    expect(silent.stoppedProducts.map((row) => row.name)).toEqual(["Fabric X", "Fabric Y"]);
    expect(result.opportunities.some((row) => row.partnerId === 2)).toBe(false); // still buying every month
  });

  it("doesn't call a customer active who bought often but not in the last year", () => {
    const invoices = monthly(4, "Gone", "2025-09-01", 3, 30_000).map((row, index) => ({ ...row, date: `2025-09-${String(1 + index * 9).padStart(2, "0")}` }));
    const gone = salesOpportunities(invoices, [], [], [], new Set(), today).opportunities[0];
    expect(gone.cycleDays).toBe(9);
    expect(gone.activeMonths12).toBe(0);
    expect(gone.regular).toBe(false);
    expect(gone.signals).toContain("silent");
  });

  it("doesn't call a customer active after 90 days without a purchase, however often they bought before", () => {
    const invoices = ["2026-08-01", "2026-08-15", "2026-09-09"].map((date) => ({ partnerId: 7, partnerName: "Quiet", date, amount: 20_000 }));
    const row = salesOpportunities(invoices, [], [], [], new Set(), "2026-12-10").opportunities[0];
    expect(row.daysSince).toBe(92);
    expect(row.regular).toBe(false);
  });

  it("compares this year with the same months last year, with monthly averages", () => {
    const invoices = [
      { partnerId: 9, partnerName: "Year", date: "2025-03-01", amount: 120_000 },
      { partnerId: 9, partnerName: "Year", date: "2025-12-20", amount: 500_000 }, // after the same day last year: not compared
      { partnerId: 9, partnerName: "Year", date: "2026-03-01", amount: 60_000 },
      { partnerId: 9, partnerName: "Year", date: "2026-10-01", amount: 30_000 },
    ];
    const row = salesOpportunities(invoices, [], [], [], new Set(), "2026-12-08").opportunities[0];
    expect(row.thisYear).toBe(90_000);
    expect(row.lastYear).toBe(120_000);
    expect(row.months).toBe(11.3);
    expect(row.change).toBe(-25);
    expect(row.signals).toContain("yearlyDrop");
    expect(row.avgThisYear).toBeCloseTo(90_000 / 11.3, 1);
  });

  it("flags a yearly drop and deprioritises customers to collect from first", () => {
    const invoices = [...monthly(3, "Dropping", "2024-12-20", 12, 100_000), ...monthly(3, "Dropping", "2025-12-20", 12, 40_000)];
    const plain = salesOpportunities(invoices, [], [], [], new Set(), today).opportunities[0];
    expect(plain.signals).toEqual(["yearlyDrop"]);
    expect(plain.change).toBe(-60);
    expect(plain.value).toBe(660_000); // 11 same months: 1.1M last year vs 440k this year
    const held = salesOpportunities(invoices, [], [], [], new Set([3]), today).opportunities[0];
    expect(held.collectFirst).toBe(true);
    expect(held.score).toBeCloseTo(plain.score * 0.3);
  });
});

describe("instalmentCustomers", () => {
  const today = "2026-12-10";
  it("finds an invoice split into several due dates, with late and next instalments and limit use", () => {
    const items = [
      { partnerId: 1, partnerName: "Split", ref: "INV/1", date: "2026-09-01", due: "2026-10-01", residual: 1000 },
      { partnerId: 1, partnerName: "Split", ref: "INV/1", date: "2026-09-01", due: "2026-11-01", residual: 1000 },
      { partnerId: 1, partnerName: "Split", ref: "INV/1", date: "2026-09-01", due: "2027-01-01", residual: 1000 },
      { partnerId: 2, partnerName: "Plain", ref: "INV/2", date: "2026-11-01", due: "2026-12-01", residual: 500 },
    ];
    const rows = instalmentCustomers(items, [{ partnerId: 1, creditLimit: 6000, paymentTerm: "3 Months" }], today);
    expect(rows).toHaveLength(1);
    expect(rows[0].lateInstalments).toBe(2);
    expect(rows[0].lateAmount).toBe(2000);
    expect(rows[0].next).toEqual({ due: "2027-01-01", amount: 1000 });
    expect(rows[0].limitUsedPct).toBe(50);
  });

  it("counts a customer whose payment term is named as instalments", () => {
    const items = [{ partnerId: 3, partnerName: "Term", ref: "INV/3", date: "2026-11-01", due: "2027-02-01", residual: 800 }];
    const rows = instalmentCustomers(items, [{ partnerId: 3, creditLimit: null, paymentTerm: "تقسيط 6 شهور" }], today);
    expect(rows[0].plans[0].instalments).toHaveLength(1);
    expect(rows[0].limitUsedPct).toBeNull();
  });
});

describe("productMatches", () => {
  const rows = [
    { partnerId: 1, templateId: 10, productName: "كتان سادة خام", code: "LIN-100", amount: 50_000, qty: 100 },
    { partnerId: 2, templateId: 10, productName: "كتان سادة خام", code: "LIN-100", amount: 20_000, qty: 40 },
    { partnerId: 1, templateId: 11, productName: "قطيفة إيطالي", code: "VEL-7", amount: 90_000, qty: 80 },
    { partnerId: 3, templateId: 12, productName: "كتان مشجر", code: "LIN-200", amount: -500, qty: -1 },
  ];
  it("matches every word of a name or code, Arabic-insensitive, biggest first, buyers counted", () => {
    expect(productMatches(rows, "كتان").map((row) => row.templateId)).toEqual([10]); // 12 has no real buyer (return only)
    expect(productMatches(rows, "lin 100")[0]).toMatchObject({ templateId: 10, customers: 2, amount: 70_000, qty: 140 });
    expect(productMatches(rows, "قطيفه ايطالي")[0].templateId).toBe(11);
    expect(productMatches(rows, " ")).toEqual([]);
    expect(productMatches([{ partnerId: 1, templateId: 5, productName: "[001000] بلاك اوت", code: "001000", amount: 10, qty: 1 }], "بلاك")[0].name).toBe("بلاك اوت");
  });
});
