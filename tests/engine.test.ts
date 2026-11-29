import { describe, expect, it } from "vitest";
import { calculate, ladderBonus, roleCommission, lineCommissionBasis, nextLadderStep, productRuleFor, tierIndex, unitPricesAfterDiscount, type SaleLine } from "@/lib/commissions/engine";
import { defaultSettings, settingsSchema } from "@/lib/commissions/schema";

const settings = settingsSchema.parse({
  ...defaultSettings("2026-11"),
  tiers: [
    { from: 0, to: 100, rate: 0.5 },
    { from: 100, to: 200, rate: 1 },
    { from: 200, to: null, rate: 1.5 },
  ],
  categoryRates: { slow: 2, digital: 3 },
  products: [
    { key: "a", sourceName: "Slow fabric", templateId: 10, templateName: "Slow fabric", category: "slow", anyPrice: true, commission: 2 },
    { key: "b", sourceName: "Digital", templateId: 20, templateName: "Digital", variantId: 201, color: "1", category: "digital", anyPrice: true, commission: 3 },
  ],
});

const line = (over: Partial<SaleLine>): SaleLine => ({ productId: 1, templateId: 1, qty: 10, amount: 1000, cashAmount: 0, day: "2026-11-02", ...over });

describe("price tiers and products", () => {
  it("measures slow-moving targets by sales value, including legacy settings", () => {
    expect(defaultSettings("2026-11").rules.categoryUnits.slow).toBe("amount");
    const legacy = settingsSchema.parse({
      ...defaultSettings("2026-11"),
      rules: { ...defaultSettings("2026-11").rules, categoryUnits: { slow: "qty", digital: "qty" } },
    });
    expect(legacy.rules.categoryUnits).toEqual({ slow: "amount", digital: "qty" });
  });
  it("uses the current price tiers as old-system tiers for settings saved before the feature", () => {
    const migrated = settingsSchema.parse({ month: "2026-11", tiers: settings.tiers, rules: {} });
    expect(migrated.rules.oldSystemTiers).toEqual(settings.tiers);
  });
  it("ignores legacy old-system rate choices and keeps the configured tiers", () => {
    const migrated = settingsSchema.parse({
      ...settings,
      rules: { ...settings.rules, oldSystemMode: "rate", oldRate: 99 },
    });
    expect(migrated.rules.oldSystemTiers).toEqual(settings.rules.oldSystemTiers);
    expect(migrated.rules).not.toHaveProperty("oldSystemMode");
    expect(migrated.rules).not.toHaveProperty("oldRate");
  });
  it("keeps product classification while ignoring legacy product rates and targets", () => {
    const migrated = settingsSchema.parse({
      ...settings,
      products: [{ ...settings.products[0], rate: 2, target: 500 }],
    });
    expect(migrated.products[0].category).toBe("slow");
    expect(migrated.products[0]).not.toHaveProperty("rate");
    expect(migrated.products[0]).not.toHaveProperty("target");
  });
  it("finds the range of a unit price", () => {
    expect(tierIndex(settings.tiers, 50)).toBe(0);
    expect(tierIndex(settings.tiers, 100)).toBe(1);
    expect(tierIndex(settings.tiers, 999)).toBe(2);
  });
  it("prefers the colour rule, then the product rule", () => {
    expect(productRuleFor(settings.products, 201, 20)?.key).toBe("b");
    expect(productRuleFor(settings.products, 202, 20)).toBeNull();
    expect(productRuleFor(settings.products, 999, 10)?.key).toBe("a");
  });
  it("reports the applicable row commission or system tier for a line", () => {
    const oldSettings = settingsSchema.parse({ ...settings, rules: { ...settings.rules, oldSystemTiers: settings.tiers } });
    expect(lineCommissionBasis(settings, 1, 10, 100, "full")).toEqual({ rate: 2, tierName: "productAny" });
    expect(lineCommissionBasis(settings, 1, 10, 100, "low")).toEqual({ rate: 2, tierName: "productAny" });
    expect(lineCommissionBasis(settings, 1, 1, 150, "full")).toEqual({ rate: 1, tierName: "range", tierKey: "B" });
    expect(lineCommissionBasis(oldSettings, 1, 1, 150, "old")).toEqual({ rate: 1, tierName: "range", tierKey: "B" });
    expect(lineCommissionBasis(settings, 1, 1, 500, "low")).toEqual({ rate: settings.rules.lowRate, tierName: "lowRate" });
  });
  it("derives the before-discount unit price when Odoo has no price_unit", () => {
    const derived = unitPricesAfterDiscount(335.98, 2, null, 10);
    expect(derived.beforeDiscount).toBeCloseTo(186.6556);
    expect(derived.afterDiscount).toBeCloseTo(167.99);
    expect(unitPricesAfterDiscount(335.98, 2, null, null).beforeDiscount).toBeCloseTo(167.99);
    expect(unitPricesAfterDiscount(335.98, 2, 200, 10).beforeDiscount).toBe(200);
  });
  it("ladder pays the highest matching step", () => {
    expect(ladderBonus(settings.rules.salesBonuses, 999_999)).toBe(0);
    expect(ladderBonus(settings.rules.salesBonuses, 1_050_000)).toBe(1000);
    expect(ladderBonus(settings.rules.salesBonuses, 1_200_000)).toBe(1500);
    expect(ladderBonus(settings.rules.salesBonuses, 5_200_000)).toBe(5000);
    expect(nextLadderStep(settings.rules.salesBonuses, 1_050_000)).toBe(1_100_000);
  });
});

describe("calculate", () => {
  const targets = { totalTarget: 1_000_000, slowTarget: 1000, digitalTarget: 100_000 };
  it("counts only the paid share of an invoice in cash sales", () => {
    const result = calculate(
      settings,
      { totalTarget: null, slowTarget: null, digitalTarget: null },
      { lines: [line({ qty: 100, amount: 10_000, cashAmount: 2_500 })], collections: 2_500 },
      { monthClosed: true },
    );

    expect(result.cashSales).toBe(2_500);
    expect(result.cashShare).toBe(25);
  });
  it("shows a numeric zero paid percentage when there are no sales", () => {
    const result = calculate(
      settings,
      { totalTarget: null, slowTarget: null, digitalTarget: null },
      { lines: [], collections: 0 },
      { monthClosed: true },
    );

    expect(result.cashShare).toBe(0);
  });
  it("line commission by tier and product", () => {
    const result = calculate(settings, { totalTarget: null, slowTarget: null, digitalTarget: null }, {
      lines: [line({ qty: 10, amount: 500 }), line({ qty: 10, amount: 1500 }), line({ templateId: 10, qty: 5, amount: 1000 }), line({ productId: 201, templateId: 20, amount: 1000 })],
      collections: 0,
    }, { monthClosed: false });
    // Product rates come from the target rows; unclassified lines use price tiers:
    // 2.5 + 15 + 20 + 30.
    expect(result.base).toBeCloseTo(67.5);
    expect(result.categories.slow.qty).toBe(5);
    expect(result.categories.digital.commission).toBeCloseTo(30);
    expect(result.regime).toBe("noTarget");
  });
  it("applies the highest met product price threshold and uses normal tiers below it", () => {
    const priceSettings = settingsSchema.parse({
      ...settings,
      products: [
        { key: "slow-threshold", sourceName: "Slow fabric", templateId: 10, templateName: "Slow fabric", category: "slow", price: 100, commission: 5 },
        { key: "slow-higher-threshold", sourceName: "Slow fabric", templateId: 10, templateName: "Slow fabric", category: "slow", price: 150, commission: 7 },
        { key: "slow-any", sourceName: "Slow fabric", templateId: 10, templateName: "Slow fabric", category: "slow", anyPrice: true, commission: 2 },
        { key: "digital-threshold", sourceName: "Digital", templateId: 30, templateName: "Digital", category: "digital", price: 100, commission: 5 },
      ],
    });
    const result = calculate(
      priceSettings,
      { totalTarget: null, slowTarget: null, digitalTarget: null },
      {
        lines: [
          line({ templateId: 10, qty: 2, amount: 200 }),
          line({ templateId: 10, qty: 2, amount: 202 }),
          line({ templateId: 10, qty: 2, amount: 198 }),
          line({ templateId: 10, qty: 2, amount: 320 }),
          line({ templateId: 30, qty: 2, amount: 202 }),
          line({ templateId: 30, qty: 2, amount: 198 }),
        ],
        collections: 0,
      },
      { monthClosed: true },
    );

    expect(result.base).toBeCloseTo(54.58);
    expect(result.categories.slow.amount).toBe(920);
    expect(result.categories.slow.commission).toBeCloseTo(43.49);
    expect(result.categories.digital.amount).toBe(400);
    expect(result.categories.digital.commission).toBeCloseTo(11.09);
    expect(lineCommissionBasis(priceSettings, 1, 10, 160, "full")).toEqual({ rate: 7, tierName: "productThreshold", price: 150 });
    expect(lineCommissionBasis(priceSettings, 1, 10, 99, "full")).toEqual({ rate: 0.5, tierName: "range", tierKey: "A" });
  });
  it("applies product commission thresholds for source categories outside target categories", () => {
    const nsSettings = settingsSchema.parse({
      ...settings,
      products: [{
        key: "ns-threshold",
        sourceName: "Rabbit",
        templateId: 10,
        templateName: "Rabbit",
        sourceCategory: "NS",
        price: 130,
        commission: 3,
      }],
    });

    expect(lineCommissionBasis(nsSettings, 1, 10, 135, "full")).toEqual({ rate: 3, tierName: "productThreshold", price: 130 });
    expect(lineCommissionBasis(nsSettings, 1, 10, 129, "full")).toEqual({ rate: 1, tierName: "range", tierKey: "B" });
    const result = calculate(
      nsSettings,
      { totalTarget: null, slowTarget: null, digitalTarget: null },
      { lines: [line({ templateId: 10, qty: 10, amount: 1_350 }), line({ templateId: 10, qty: 10, amount: 1_290 })], collections: 0 },
      { monthClosed: true },
    );
    expect(result.base).toBeCloseTo(53.4);
  });
  it("below 50% pays 0.1% of sales only", () => {
    const result = calculate(settings, { ...targets, slowTarget: null }, { lines: [line({ qty: 1000, amount: 400_000, cashAmount: 400_000 })], collections: 900_000 }, { monthClosed: true });
    expect(result.regime).toBe("low");
    expect(result.beforeCollection).toBeCloseTo(400);
    expect(result.collectionFactor).toBe(225);
    expect(result.total).toBeCloseTo(900);
    expect(result.belowMinimum).toBe(true);
  });
  it("keeps Product Category commission at low achievement and applies the low rate only to other sales", () => {
    const result = calculate(
      settings,
      { totalTarget: 1_000_000, slowTarget: 200_000, digitalTarget: null },
      {
        lines: [
          line({ templateId: 10, qty: 100, amount: 50_000 }),
          line({ qty: 1000, amount: 350_000 }),
        ],
        collections: 400_000,
      },
      { monthClosed: true },
    );
    expect(result.regime).toBe("low");
    expect(result.categories.slow.achievement).toBe(25);
    expect(result.categories.slow.commission).toBe(1_000);
    expect(result.adjustments.find((item) => item.key === "lowRate")?.amount).toBe(1_350);
    expect(result.adjustments.find((item) => item.key === "slowDeduction")?.amount).toBeCloseTo(-787.5);
    expect(result.beforeCollection).toBeCloseTo(562.5);
  });
  it("applies collections to the commission component only, then adds bonuses and deductions", () => {
    const data = { lines: [line({ qty: 1000, amount: 100_000 })], collections: 50_000 };
    const half = calculate(settings, { totalTarget: null, slowTarget: null, digitalTarget: null }, data, { monthClosed: false });
    expect(half.beforeCollection).toBe(1_000);
    expect(half.collectionRatio).toBe(50);
    expect(half.collectionFactor).toBe(50);
    expect(half.total).toBe(500);
    expect(half.adjustments.find((item) => item.key === "collectionShare")?.amount).toBe(-500);

    const withBonus = calculate(
      settings,
      { totalTarget: 50_000, slowTarget: null, digitalTarget: null },
      { lines: [line({ qty: 1000, amount: 100_000, cashAmount: 100_000 })], collections: 50_000 },
      { monthClosed: false },
    );
    expect(withBonus.regime).toBe("full");
    expect(withBonus.base).toBe(1_000);
    expect(withBonus.adjustments.find((item) => item.key === "allTargets")?.amount).toBe(200);
    expect(withBonus.adjustments.find((item) => item.key === "cash")?.amount).toBe(2_000);
    expect(withBonus.total).toBe(2_700);

    const over = calculate(settings, { totalTarget: null, slowTarget: null, digitalTarget: null }, { ...data, collections: 150_000 }, { monthClosed: false });
    expect(over.collectionRatio).toBe(150);
    expect(over.collectionFactor).toBe(150);
    expect(over.total).toBe(3_500);
    expect(over.adjustments.find((item) => item.key === "collectionShare")?.amount).toBe(500);
  });
  it("measures open-month achievement against targets prorated by elapsed days", () => {
    const result = calculate(
      settings,
      { totalTarget: 1_000_000, slowTarget: 1_000, digitalTarget: 100_000, rangeTargets: [null, null, 200_000] },
      {
        lines: [
          line({ amount: 224_750, qty: 1000 }),
          line({ templateId: 10, amount: 250, qty: 1 }),
          line({ productId: 201, templateId: 20, amount: 25_000, qty: 100 }),
        ],
        collections: 125_000,
      },
      { monthClosed: false, targetProgress: 0.25 },
    );
    expect(result.totalTarget).toBe(1_000_000);
    expect(result.totalTargetToDate).toBe(250_000);
    expect(result.achievement).toBe(100);
    expect(result.regime).toBe("full");
    expect(result.categories.slow.targetToDate).toBe(250);
    expect(result.categories.slow.achievement).toBe(100);
    expect(result.categories.digital.targetToDate).toBe(25_000);
    expect(result.categories.digital.achievement).toBe(100);
    expect(result.tiers[2].targetToDate).toBe(50_000);
    expect(result.tiers[2].achievement).toBeGreaterThan(100);
    expect(result.collectionRatio).toBe(50);
    expect(result.collectionFactor).toBe(50);

    const closed = calculate(
      settings,
      { totalTarget: 1_000_000, slowTarget: 1_000, digitalTarget: 100_000 },
      { lines: [line({ amount: 250_000, qty: 1000 })], collections: 125_000 },
      { monthClosed: true, targetProgress: 0.25 },
    );
    expect(closed.totalTargetToDate).toBe(1_000_000);
    expect(closed.achievement).toBe(25);
  });
  it("uses old price tiers for ordinary products while Product Category commission remains independent", () => {
    const oldSettings = settingsSchema.parse({
      ...settings,
      products: [
        ...settings.products,
        { key: "ns-any", sourceName: "NS item", templateId: 30, templateName: "NS item", sourceCategory: "NS", anyPrice: true, commission: 4 },
      ],
      rules: {
        ...settings.rules,
        slowMinPct: 60,
        slowDeductionPct: 15,
        oldSystemTiers: [
          { from: 0, to: 200, rate: 0.2 },
          { from: 200, to: null, rate: 0.4 },
        ],
      },
    });
    const result = calculate(
      oldSettings,
      { totalTarget: 1_000_000, slowTarget: 200_000, digitalTarget: null },
      {
        lines: [
          line({ amount: 450_000, qty: 1000 }),
          line({ templateId: 10, amount: 50_000, qty: 50 }),
          line({ templateId: 30, amount: 100_000, qty: 100 }),
        ],
        collections: 600_000,
      },
      { monthClosed: true },
    );
    expect(result.regime).toBe("old");
    expect(result.categories.slow.achievement).toBe(25);
    expect(result.categories.slow.commission).toBe(1_000);
    expect(result.oldTiers[1]).toMatchObject({ amount: 450_000, commission: 1_800 });
    expect(result.ns).toMatchObject({ amount: 100_000, commission: 4_000 });
    expect(result.oldTiers[1].rate).toBeCloseTo(0.4);
    expect(result.adjustments.find((item) => item.key === "oldTiers")?.amount).toBe(6_800);
    expect(result.adjustments.find((item) => item.key === "slowDeduction")?.amount).toBeCloseTo(-1_012.5);
    expect(result.beforeCollection).toBeCloseTo(5_787.5);
  });
  it("reports NS sales and commission separately from regular price ranges", () => {
    const nsSettings = settingsSchema.parse({
      ...settings,
      products: [{ key: "ns", sourceName: "NS item", templateId: 30, templateName: "NS item", sourceCategory: " NS ", anyPrice: true, commission: 4 }],
      rules: {
        ...settings.rules,
        oldSystemTiers: [{ from: 0, to: 200, rate: 0.2 }, { from: 200, to: null, rate: 0.4 }],
      },
    });
    const data = {
      lines: [line({ amount: 20_000, qty: 100 }), line({ templateId: 30, amount: 10_000, qty: 50 })],
      collections: 30_000,
    };
    const low = calculate(nsSettings, { totalTarget: 1_000_000, slowTarget: null, digitalTarget: null }, data, { monthClosed: true });
    const old = calculate(nsSettings, { totalTarget: 50_000, slowTarget: null, digitalTarget: null }, data, { monthClosed: true });
    const full = calculate(nsSettings, { totalTarget: 20_000, slowTarget: null, digitalTarget: null }, data, { monthClosed: true });

    expect(low.regime).toBe("low");
    expect(low.ns).toMatchObject({ amount: 10_000, commission: 400 });
    expect(low.tiers[2]).toMatchObject({ amount: 20_000, commission: 300 });
    expect(old.regime).toBe("old");
    expect(old.ns).toMatchObject({ amount: 10_000, commission: 400 });
    expect(old.oldTiers[1]).toMatchObject({ amount: 20_000, commission: 80 });
    expect(full.regime).toBe("full");
    expect(full.ns).toMatchObject({ amount: 10_000, commission: 400 });
    expect(full.tiers[2]).toMatchObject({ amount: 20_000, commission: 300 });
  });
  it("sends NS sales below their configured price floor to the active price ranges", () => {
    const nsSettings = settingsSchema.parse({
      ...settings,
      products: [{ key: "ns", sourceName: "NS item", templateId: 30, templateName: "NS item", sourceCategory: "NS", price: 150, commission: 4 }],
      rules: {
        ...settings.rules,
        oldSystemTiers: [{ from: 0, to: 200, rate: 0.2 }, { from: 200, to: null, rate: 0.4 }],
      },
    });
    const data = { lines: [line({ templateId: 30, qty: 10, amount: 1_000 })], collections: 1_000 };
    const low = calculate(nsSettings, { totalTarget: 3_000, slowTarget: null, digitalTarget: null }, data, { monthClosed: true });
    const old = calculate(nsSettings, { totalTarget: 2_000, slowTarget: null, digitalTarget: null }, data, { monthClosed: true });
    const full = calculate(nsSettings, { totalTarget: 500, slowTarget: null, digitalTarget: null }, data, { monthClosed: true });

    for (const result of [low, old, full]) expect(result.ns).toMatchObject({ amount: 0, commission: 0 });
    expect(low.regime).toBe("low");
    expect(low.tiers[1].amount).toBe(1_000);
    expect(low.adjustments.find((item) => item.key === "lowRate")?.amount).toBe(1);
    expect(old.regime).toBe("old");
    expect(old.oldTiers[0]).toMatchObject({ amount: 1_000, commission: 2 });
    expect(full.regime).toBe("full");
    expect(full.tiers[1]).toMatchObject({ amount: 1_000, commission: 10 });
  });
  it("keeps exactly 70% in the old system and switches to full above 70%", () => {
    const targets = { totalTarget: 1_000_000, slowTarget: null, digitalTarget: null };
    const at70 = calculate(settings, targets, { lines: [line({ qty: 1000, amount: 700_000 })], collections: 700_000 }, { monthClosed: true });
    const above70 = calculate(settings, targets, { lines: [line({ qty: 1000, amount: 700_001 })], collections: 700_001 }, { monthClosed: true });
    expect(at70.regime).toBe("old");
    expect(above70.regime).toBe("full");
  });
  it("uses separate old-system price tiers for regular products and keeps category rates", () => {
    const oldSettings = settingsSchema.parse({
      ...settings,
      rules: {
        ...settings.rules,
        oldSystemTiers: [
          { from: 0, to: 200, rate: 0.2 },
          { from: 200, to: null, rate: 0.4 },
        ],
      },
    });
    const result = calculate(
      oldSettings,
      { totalTarget: 1_000_000, slowTarget: null, digitalTarget: null },
      {
        lines: [
          line({ amount: 300_000, qty: 1_000 }),
          line({ templateId: 10, amount: 100_000, qty: 100 }),
          line({ productId: 201, templateId: 20, amount: 200_000, qty: 200 }),
        ],
        collections: 600_000,
      },
      { monthClosed: true },
    );
    expect(result.regime).toBe("old");
    expect(result.base).toBe(12_500);
    expect(result.oldTiers.map(({ amount, rate, commission }) => ({ amount, rate, commission }))).toEqual([
      { amount: 0, rate: 0.2, commission: 0 },
      { amount: 300_000, rate: 0.4, commission: 1_200 },
    ]);
    expect(result.total).toBe(9_200);
    expect(result.adjustments.find((item) => item.key === "oldTiers")?.amount).toBe(9_200);
  });
  it("full system with every bonus", () => {
    const lines = [
      line({ qty: 1000, amount: 1_000_000, cashAmount: 1_000_000 }), // tier C (1000/m) → 15,000
      line({ templateId: 10, qty: 1200, amount: 60_000, cashAmount: 60_000 }), // slow → 1,200
      line({ productId: 201, templateId: 20, qty: 500, amount: 120_000, cashAmount: 0 }), // digital → 3,600
    ];
    const result = calculate(settings, targets, { lines, collections: 1_500_000 }, { monthClosed: false });
    expect(result.regime).toBe("full");
    expect(result.allTargetsMet).toBe(true);
    expect(result.base).toBeCloseTo(19_800);
    // +20% (3,960) + cash 2,000 + collections 2,000 + ladder 1,500 (1.18M)
    expect(result.total).toBeCloseTo((19_800 * 1_500_000) / 1_180_000 + 3_960 + 2_000 + 2_000 + 1_500);
  });
  it("slow-moving value under 60% of target deducts 15%", () => {
    const lines = [line({ qty: 1000, amount: 900_000 }), line({ templateId: 10, qty: 100, amount: 5_000 })];
    const result = calculate(settings, { ...targets, slowTarget: 100_000 }, { lines, collections: 0 }, { monthClosed: false });
    const deduction = result.adjustments.find((item) => item.key === "slowDeduction")!;
    expect(deduction.met).toBe(true);
    expect(deduction.amount).toBeCloseTo(-0.15 * (result.base - result.categories.slow.commission));
  });
  it("applies the slow-moving deduction even when the total sales target is below 50%", () => {
    const lines = [line({ qty: 1000, amount: 400_000 }), line({ templateId: 10, qty: 100, amount: 5_000 })];
    const result = calculate(settings, { ...targets, slowTarget: 100_000 }, { lines, collections: 0 }, { monthClosed: true });
    const deduction = result.adjustments.find((item) => item.key === "slowDeduction")!;
    expect(result.regime).toBe("low");
    expect(deduction.met).toBe(true);
    expect(deduction.applies).toBe(true);
    expect(deduction.amount).toBeCloseTo(-0.15 * (result.base - result.categories.slow.commission));
  });
  it("compares slow-moving sales value against the rep's explicit target", () => {
    const lines = [line({ templateId: 10, qty: 100, amount: 5_000 })];
    const missing = calculate(settings, { ...targets, slowTarget: null }, { lines, collections: 0 }, { monthClosed: false });
    expect(missing.categories.slow.target).toBeNull();
    const entered = calculate(settings, { ...targets, slowTarget: 20_000 }, { lines, collections: 0 }, { monthClosed: false });
    expect(entered.categories.slow.unit).toBe("amount");
    expect(entered.categories.slow.achieved).toBe(5_000);
    expect(entered.categories.slow.target).toBe(20_000);
    expect(entered.categories.slow.achievement).toBe(25);
  });
});

describe("price-range targets", () => {
  it("measures each range and counts it in all targets met", () => {
    // Range C (1,100/m); a missing slow target is intentionally ignored.
    const lines = [line({ qty: 1000, amount: 1_100_000, cashAmount: 1_100_000 }), line({ templateId: 10, qty: 600, amount: 30_000 })];
    const base = { totalTarget: 1_000_000, slowTarget: null, digitalTarget: null };
    const met = calculate(settings, { ...base, rangeTargets: [null, null, 1_000_000] }, { lines, collections: 0 }, { monthClosed: false });
    expect(met.tiers[2].achievement).toBeCloseTo(110);
    expect(met.allTargetsMet).toBe(true);
    const missed = calculate(settings, { ...base, rangeTargets: [200_000, null, null] }, { lines, collections: 0 }, { monthClosed: false });
    expect(missed.tiers[0].achievement).toBe(0);
    expect(missed.allTargetsMet).toBe(false);
  });
});

describe("cash and collections bonus minimum achievement", () => {
  const withMin = (cash: number | null, collection: number | null) =>
    settingsSchema.parse({ ...settings, rules: { ...settings.rules, cashMinAchievementPct: cash, collectionMinAchievementPct: collection } });
  const data = { lines: [line({ qty: 1000, amount: 300_000, cashAmount: 300_000 })], collections: 400_000 };
  const targets = { totalTarget: 1_000_000, slowTarget: null, digitalTarget: null };
  const bonus = (result: ReturnType<typeof calculate>, key: string) => result.adjustments.find((item) => item.key === key)!;

  it("empty minimum: paid only once the target is met", () => {
    const result = calculate(withMin(null, null), targets, data, { monthClosed: true });
    expect(result.achievement).toBe(30);
    expect(bonus(result, "cash").amount).toBe(0);
    expect(bonus(result, "cash").gate).toEqual({ required: 100, achievement: 30, met: false, preset: false });
    expect(bonus(result, "collection").amount).toBe(0);
  });
  it("a modest minimum pays the bonuses even below the 50% / 70% levels", () => {
    const result = calculate(withMin(25, 25), targets, data, { monthClosed: true });
    expect(result.regime).toBe("low");
    expect(bonus(result, "cash").amount).toBe(2000);
    expect(bonus(result, "collection").amount).toBe(2000);
  });
  it("still needs its own condition", () => {
    const result = calculate(withMin(25, 25), targets, { ...data, collections: 100_000 }, { monthClosed: true });
    expect(bonus(result, "collection").amount).toBe(0);
  });
});

describe("monthly sales ladder needs the total target", () => {
  const ladderSettings = (min: number | null) =>
    settingsSchema.parse({ ...settings, rules: { ...settings.rules, salesBonuses: [{ from: 0, to: null, amount: 1500 }], salesLadderMinAchievementPct: min } });
  const targets = { totalTarget: 1_000_000, slowTarget: null, digitalTarget: null };
  const ladder = (result: ReturnType<typeof calculate>) => result.adjustments.find((item) => item.key === "salesLadder")!;
  const run = (amount: number, min: number | null) =>
    calculate(ladderSettings(min), targets, { lines: [line({ qty: 1000, amount, cashAmount: amount })], collections: 0 }, { monthClosed: true });

  it("not paid below 100% of the total target", () => {
    const result = run(900_000, null);
    expect(ladder(result).amount).toBe(0);
    expect(ladder(result).gate).toMatchObject({ required: 100, met: false, preset: false });
  });
  it("paid once the total target is achieved", () => {
    expect(ladder(run(1_000_000, null)).amount).toBe(1500);
  });
  it("follows a minimum saved in settings", () => {
    expect(ladder(run(900_000, 85)).amount).toBe(1500);
  });
});

describe("management role commissions", () => {
  const roles = {
    ...settings.rules.roles,
    teamLeaderTiers: [
      { from: 0, to: 500, rate: 0.5 },
      { from: 500, to: 1000, rate: 1 },
      { from: 1000, to: null, rate: 2 },
    ],
    deptManagerTarget: 1_000_000,
    deptManagerFixed: 5000,
    deptManagerOverPct: 1,
    deputyPct: 0.25,
    staffSalesSteps: [
      { from: 80, to: 100, amount: 1000 },
      { from: 100, to: 120, amount: 2000 },
      { from: 120, to: null, amount: 3000 },
    ],
    staffCollectionSteps: [
      { from: 90, to: null, amount: 1500 },
    ],
  };

  it("Team Leader: each team line by its unit-price tier", () => {
    const teamLines = [line({ qty: 100, amount: 40_000 }), line({ qty: 100, amount: 80_000 }), line({ qty: 10, amount: 15_000 })];
    const result = roleCommission(roles, { role: "teamLeader", teamLines, teamSize: 2 });
    // 400/m → 0.5 %, 800/m → 1 %, 1,500/m → 2 %
    expect(result.amount).toBe(200 + 800 + 300);
    expect(result.sales).toBe(135_000);
    expect(result.tiers?.map((tier) => tier.sales)).toEqual([40_000, 80_000, 15_000]);
  });
  it("Department Manager: fixed amount at the target plus % of the excess", () => {
    expect(roleCommission(roles, { role: "deptManager", departmentSales: 900_000 }).amount).toBe(0);
    expect(roleCommission(roles, { role: "deptManager", departmentSales: 1_200_000 }).amount).toBe(5000 + 2000);
    expect(roleCommission({ ...roles, deptManagerTarget: null }, { role: "deptManager", departmentSales: 9_000_000 }).amount).toBe(0);
  });
  it("Deputy: % of the department's sales", () => {
    expect(roleCommission(roles, { role: "deputyManager", departmentSales: 2_000_000 }).amount).toBe(5000);
  });
  it("Sales & collections employee: a fixed amount for the % range of sales achievement and of collections", () => {
    const result = roleCommission(roles, { role: "salesCollections", departmentSales: 1_100_000, departmentCollections: 880_000, departmentTarget: 1_000_000 });
    expect(result.salesPct).toBeCloseTo(110);
    expect(result.salesStep).toEqual({ index: 1, amount: 2000 });
    expect(result.collectionPct).toBeCloseTo(80);
    expect(result.collectionStep?.index).toBe(-1);
    expect(result.amount).toBe(2000);
    expect(roleCommission(roles, { role: "salesCollections", departmentSales: 1_300_000, departmentCollections: 1_300_000, departmentTarget: 1_000_000 }).amount).toBe(3000 + 1500);
    // No target → sales achievement can't be measured; collections still count.
    expect(roleCommission(roles, { role: "salesCollections", departmentSales: 1_000_000, departmentCollections: 950_000, departmentTarget: null }).amount).toBe(1500);
  });
  it("adds to the person's total, not scaled by collections", () => {
    const withRoles = settingsSchema.parse({ ...settings, rules: { ...settings.rules, roles } });
    const result = calculate(withRoles, { totalTarget: null, slowTarget: null, digitalTarget: null }, { lines: [], collections: 0 }, {
      monthClosed: true,
      role: { role: "deputyManager", departmentSales: 2_000_000 },
    });
    expect(result.adjustments.find((item) => item.key === "deputyManager")?.amount).toBe(5000);
    expect(result.total).toBe(5000);
  });
});
