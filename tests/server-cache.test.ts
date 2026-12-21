import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CacheStatus } from "@/lib/cache/shared";

const disk = new Map<string, { at: number; value: unknown }>();
let status: CacheStatus | null = null;
const tasks: Promise<unknown>[] = [];
vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (task: () => Promise<unknown>) => tasks.push(task()) }));
vi.mock("@/lib/cache/shared", async (orig) => ({
  ...(await orig<typeof import("@/lib/cache/shared")>()),
  readShared: async (key: string) => disk.get(key) ?? null,
  writeShared: async (key: string, at: number, value: unknown) => void disk.set(key, { at, value }),
  readCacheStatus: async () => status,
}));

const { cached, clearCache, startRound, MINUTE } = await import("@/lib/finance/core");
const { encodeShared, decodeShared } = await import("@/lib/cache/shared");

const serverSaved = (key: string, at: number, value: unknown) => {
  disk.set(key, { at, value });
  status = { seenAt: at, keys: { ...status?.keys, [key]: at }, round: null, nextAt: null };
};
const settle = async () => {
  await Promise.all(tasks.splice(0));
};

describe("Odoo reads: pulled on the data server, read on Vercel", () => {
  beforeEach(() => {
    disk.clear();
    status = null;
    tasks.length = 0;
    clearCache();
    vi.useRealTimers();
    delete process.env.NS_CACHE_SERVER;
  });

  it("keeps Map / Set / Date through the saved copy", () => {
    const value = { m: new Map([[1, new Set(["a"])]]), d: new Date(5) };
    const back = decodeShared<typeof value>("k", encodeShared("k", 7, value))!;
    expect(back.value.m.get(1)!.has("a")).toBe(true);
    expect(back.value.d.getTime()).toBe(5);
  });

  it("uses the server's copy and never reads Odoo while the server has one", async () => {
    serverSaved("sales", Date.now() - 10 * 60 * MINUTE, "server");
    const load = vi.fn(async () => "odoo");
    expect(await cached("sales", MINUTE, load)).toBe("server");
    expect(await cached("sales", MINUTE, load)).toBe("server");
    expect(load).not.toHaveBeenCalled();
  });

  it("takes a newer server copy after the minute's status check", async () => {
    vi.useFakeTimers();
    serverSaved("sales", Date.now() - 1000, 1);
    const load = vi.fn(async () => 0);
    expect(await cached("sales", MINUTE, load)).toBe(1);
    serverSaved("sales", Date.now(), 2);
    vi.advanceTimersByTime(61_000);
    expect(await cached("sales", MINUTE, load)).toBe(1);
    await settle();
    expect(await cached("sales", MINUTE, load)).toBe(2);
    expect(load).not.toHaveBeenCalled();
  });

  it("a read the server doesn't pull: another instance's young copy, else Odoo once, then kept for the TTL", async () => {
    disk.set("young", { at: Date.now() - 1000, value: "shared" });
    const load = vi.fn(async () => "odoo");
    expect(await cached("young", MINUTE, load)).toBe("shared");
    disk.set("old", { at: Date.now() - 10 * MINUTE, value: "stale" });
    expect(await Promise.all([cached("old", MINUTE, load), cached("old", MINUTE, load)])).toEqual(["odoo", "odoo"]);
    expect(load).toHaveBeenCalledTimes(1);
    await settle();
    expect(disk.get("old")?.value).toBe("odoo");
  });

  it("local reads stay on this instance only", async () => {
    let n = 0;
    const load = async () => ++n;
    expect(await cached("sheet", MINUTE, load, { local: true })).toBe(1);
    expect(await cached("sheet", MINUTE, load, { local: true })).toBe(1);
    expect(disk.has("sheet")).toBe(false);
  });

  it("on the data server every read is pulled once per round and saved", async () => {
    process.env.NS_CACHE_SERVER = "1";
    const load = vi.fn(async () => "fresh");
    const finish = startRound();
    expect(await Promise.all([cached("a", MINUTE, load), cached("a", MINUTE, load)])).toEqual(["fresh", "fresh"]);
    expect(Object.keys(finish())).toEqual(["a"]);
    expect(load).toHaveBeenCalledTimes(1);
    expect(disk.get("a")?.value).toBe("fresh");
  });

  it("Odoo down: the last copy of any age is shown, and Odoo is tried again after a minute", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    disk.set("old", { at: Date.now() - 2 * 24 * 60 * MINUTE, value: "old" });
    const load = vi.fn(async (): Promise<string> => {
      throw new Error("odoo down");
    });
    expect(await cached("old", 5 * MINUTE, load)).toBe("old");
    expect(await cached("old", 5 * MINUTE, load)).toBe("old");
    expect(load).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + MINUTE + 1000);
    expect(await cached("old", 5 * MINUTE, load)).toBe("old");
    expect(load).toHaveBeenCalledTimes(2);
    await expect(cached("none", 5 * MINUTE, load)).rejects.toThrow("odoo down");
  });
});
