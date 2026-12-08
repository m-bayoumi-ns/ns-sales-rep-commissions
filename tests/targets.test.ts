import { describe, expect, it } from "vitest";
import { raiseRepTargets, raiseTotalTarget } from "@/lib/commissions/targets";

describe("raising the sheet's targets", () => {
  it("adds the % and rounds to the nearest 50,000 or 100,000", () => {
    expect(raiseTotalTarget(10_000_000, { pct: 10, roundTo: 50_000 })).toBe(11_000_000);
    expect(raiseTotalTarget(5_500_000, { pct: 7, roundTo: 50_000 })).toBe(5_900_000); // 5,885,000
    expect(raiseTotalTarget(5_500_000, { pct: 7, roundTo: 100_000 })).toBe(5_900_000);
    expect(raiseTotalTarget(4_000_000, { pct: 3, roundTo: 50_000 })).toBe(4_100_000); // 4,120,000
    expect(raiseTotalTarget(4_000_000, { pct: 3, roundTo: 100_000 })).toBe(4_100_000);
    expect(raiseTotalTarget(7_000_000, { pct: 5, roundTo: 100_000 })).toBe(7_400_000); // 7,350,000 → up
  });
  it("leaves targets alone with no increase or no target", () => {
    expect(raiseTotalTarget(4_000_000, { pct: 0, roundTo: 50_000 })).toBe(4_000_000);
    expect(raiseTotalTarget(null, { pct: 10, roundTo: 50_000 })).toBeNull();
  });
  it("keeps each price range's share of the raised total", () => {
    const rep = raiseRepTargets({ totalTarget: 10_000_000, rangeTargets: [3_500_000, 900_000, 5_500_000] }, { pct: 10, roundTo: 50_000 });
    expect(rep.totalTarget).toBe(11_000_000);
    expect(rep.rangeTargets).toEqual([3_850_000, 990_000, 6_050_000]);
  });
});
