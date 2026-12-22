import { describe, expect, it } from "vitest";
import { cleanOdooPull, inPullWindow, projectPullRule, pullBlocked } from "@/lib/odoo-pull";

// 2026-12-22 is a Tuesday; Cairo is UTC+2 in December.
const cairo = (hhmm: string, day = "2026-12-22") => new Date(`${day}T${hhmm}:00+02:00`);

describe("odoo pull settings", () => {
  it("fills every project with its old default when the file is missing", () => {
    const s = cleanOdooPull(null);
    expect(s.paused).toBe(false);
    expect(s.projects["ns-order-tracker"].hours).toBe(0.1);
    expect(s.projects["ns-stock"].hours).toBe(1);
  });

  it("keeps periods inside each project's limits", () => {
    const s = cleanOdooPull({ projects: { "ns-payment-methods": { hours: 0.01 } as never, "ns-home": { hours: 999 } as never } });
    expect(s.projects["ns-payment-methods"].hours).toBe(0.25);
    expect(s.projects["ns-home"].hours).toBe(168);
  });

  it("stops a project when it or all projects are paused", () => {
    const s = cleanOdooPull(null);
    expect(pullBlocked(projectPullRule(s, "ns-home"), cairo("12:00"))).toBeNull();
    s.projects["ns-home"].paused = true;
    expect(pullBlocked(projectPullRule(s, "ns-home"), cairo("12:00"))).toBe("paused");
    expect(pullBlocked(projectPullRule({ ...s, paused: true }, "ns-stock"), cairo("12:00"))).toBe("paused");
  });

  it("follows the shared working hours unless the project has its own", () => {
    const s = cleanOdooPull({ window: { enabled: true, start: "08:00", end: "18:00", days: [0, 1, 2, 3, 4, 6] } });
    expect(pullBlocked(projectPullRule(s, "ns-home"), cairo("07:30"))).toBe("outside_window");
    expect(pullBlocked(projectPullRule(s, "ns-home"), cairo("09:00"))).toBeNull();
    s.projects["ns-home"] = { ...s.projects["ns-home"], ownWindow: true, window: { enabled: false, start: "08:00", end: "18:00", days: [] } };
    expect(pullBlocked(projectPullRule(s, "ns-home"), cairo("07:30"))).toBeNull();
  });

  it("handles overnight hours and the day they started", () => {
    const w = { enabled: true, start: "22:00", end: "06:00", days: [2] };
    expect(inPullWindow(w, cairo("23:00"))).toBe(true); // Tuesday night
    expect(inPullWindow(w, cairo("05:00", "2026-12-23"))).toBe(true); // after midnight, still Tuesday's window
    expect(inPullWindow(w, cairo("05:00"))).toBe(false); // Tuesday early morning = Monday's window
  });
});
