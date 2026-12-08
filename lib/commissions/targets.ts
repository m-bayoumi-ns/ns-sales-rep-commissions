/** Raising the sheet's targets by a percentage, set per month in Settings → Sales reps and targets. */
export type TargetIncrease = { pct: number; roundTo: 50_000 | 100_000 };

export const NO_TARGET_INCREASE: TargetIncrease = { pct: 0, roundTo: 50_000 };

/** The total target raised by `pct` %, rounded to the nearest 50,000 / 100,000 (never below one step). */
export function raiseTotalTarget(value: number | null, increase: TargetIncrease | null | undefined): number | null {
  if (value == null || value <= 0 || !increase || !(increase.pct > 0)) return value;
  const step = increase.roundTo;
  return Math.max(step, Math.round((value * (1 + increase.pct / 100)) / step) * step);
}

/**
 * A rep's targets after the increase: the total is raised and rounded; the price-range targets (A, B, C)
 * keep their share of the total, so they still add up the same way as in the sheet.
 */
export function raiseRepTargets<T extends { totalTarget: number | null; rangeTargets: (number | null)[] }>(rep: T, increase: TargetIncrease | null | undefined): T {
  const total = raiseTotalTarget(rep.totalTarget, increase);
  if (total === rep.totalTarget || rep.totalTarget == null || rep.totalTarget <= 0 || total == null) return rep;
  const ratio = total / rep.totalTarget;
  return { ...rep, totalTarget: total, rangeTargets: rep.rangeTargets.map((value) => (value == null ? null : Math.round(value * ratio))) };
}
