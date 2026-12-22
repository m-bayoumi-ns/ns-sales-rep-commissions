import { describe, expect, it } from "vitest";
import { cleanOdooPull, duePull, inSpan, lastOccurrence, projectPullRule } from "@/lib/odoo-pull";

// 2026-12-22 is a Tuesday; Cairo is UTC+2 in December.
const at = (hhmm: string, day = "2026-12-22") => Date.parse(`${day}T${hhmm}:00+02:00`);

describe("odoo pull schedule", () => {
  it("defaults: quick times by day, full pull at 03:00", () => {
    const s = cleanOdooPull(null);
    expect(s.schema).toBe(2);
    expect(s.times.full).toBe("03:00");
    expect(s.times.times).toContain("10:00");
  });

  it("keeps the old 'every N hours' of each project as a quick 'every'", () => {
    const s = cleanOdooPull({ schema: 1, paused: false, window: { enabled: true, start: "08:00", end: "20:00" }, projects: { "ns-home": { hours: 0.25 }, "ns-stock": { hours: 1, paused: true } } } as never);
    expect(s.projects["ns-home"].ownTimes).toBe(true);
    expect(s.projects["ns-home"].times.every).toEqual({ enabled: true, minutes: 15, from: "08:00", to: "20:00" });
    expect(s.projects["ns-stock"].paused).toBe(true);
  });

  it("finds the last time the clock showed a time", () => {
    expect(lastOccurrence("03:00", at("12:30"))).toBe(at("03:00"));
    expect(lastOccurrence("23:00", at("12:30"))).toBe(at("23:00", "2026-12-21"));
    expect(inSpan("22:00", "06:00", at("23:30"))).toBe(true);
    expect(inSpan("22:00", "06:00", at("12:00"))).toBe(false);
  });

  it("runs the night full pull once, then quick pulls at their times", () => {
    const rule = projectPullRule(cleanOdooPull(null), "ns-home");
    expect(duePull(rule, { fullAt: null, quickAt: null }, at("12:00"))?.kind).toBe("full");
    expect(duePull(rule, { fullAt: at("02:59"), quickAt: null }, at("03:00"))?.kind).toBe("full");
    expect(duePull(rule, { fullAt: at("03:00"), quickAt: null }, at("09:59"))).toBeNull();
    expect(duePull(rule, { fullAt: at("03:00"), quickAt: null }, at("10:00"))).toEqual({ kind: "quick", reason: "at 10:00" });
    expect(duePull(rule, { fullAt: at("03:00"), quickAt: at("10:00") }, at("12:59"))).toBeNull();
    expect(duePull(rule, { fullAt: at("03:00"), quickAt: at("10:00") }, at("13:05"))?.kind).toBe("quick");
  });

  it("Pull now, every N minutes, and pause", () => {
    const s = cleanOdooPull(null);
    s.projects["ns-order-tracker"] = { ...s.projects["ns-order-tracker"], ownTimes: true, times: { times: [], every: { enabled: true, minutes: 10, from: "09:00", to: "23:00" }, full: "03:00" } };
    const rule = projectPullRule(s, "ns-order-tracker");
    expect(duePull(rule, { fullAt: at("03:00"), quickAt: at("11:55") }, at("12:00"))).toBeNull();
    expect(duePull(rule, { fullAt: at("03:00"), quickAt: at("11:50") }, at("12:00"))?.reason).toBe("every 10 min");
    expect(duePull(rule, { fullAt: at("03:00"), quickAt: at("08:00") }, at("08:30"))).toBeNull();
    expect(duePull({ ...rule, quickAt: new Date(at("08:20")).toISOString() }, { fullAt: at("03:00"), quickAt: at("08:00") }, at("08:30"))?.kind).toBe("quick");
    expect(duePull({ ...rule, refreshedAt: new Date(at("08:20")).toISOString() }, { fullAt: at("03:00"), quickAt: null }, at("08:30"))?.kind).toBe("full");
    expect(duePull(projectPullRule({ ...s, paused: true }, "ns-order-tracker"), { fullAt: null, quickAt: null }, at("12:00"))).toBeNull();
  });
});
