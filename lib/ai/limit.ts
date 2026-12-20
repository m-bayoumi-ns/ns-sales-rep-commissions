import "server-only";
import type { AppUser } from "@/lib/auth/types";
import { listFiles, readJson } from "@/lib/data/data-store";

/**
 * The daily limit on AI questions (Naguib Code and the AI home), the same on every ns-* site and in the Android app:
 * the limits are one file on the data server, set in the main dashboard's Settings → General, and a user's questions
 * today are counted from their chats there (every site and the app write them), so asking on another site or in the
 * app uses up the same allowance. The day is Cairo's.
 *
 * This file is the same in every ns-* site that has the AI chat: change it everywhere together.
 */
export const AI_LIMITS_KEY = "_ai/limits.json";
export const MAX_DAILY_LIMIT = 1_000;

export type AiLimits = {
  /** Questions a day for every account (null: no limit). */
  daily: number | null;
  /** Super admins are counted too. */
  admins: boolean;
  /** An account's own limit by user id, in place of `daily` (null: no limit for that account). */
  users: Record<string, number | null>;
  updatedAt?: string;
  updatedBy?: string;
};

/** Before the limits are first saved in Settings: 3 questions a day, super admins without a limit. */
export const DEFAULT_LIMITS: AiLimits = { daily: 3, admins: false, users: {} };

const count = (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_DAILY_LIMIT ? value : null;

export async function readAiLimits(): Promise<AiLimits> {
  const file = await readJson<Partial<AiLimits>>(AI_LIMITS_KEY).catch(() => null);
  if (!file) return DEFAULT_LIMITS;
  const users: Record<string, number | null> = {};
  for (const [id, value] of Object.entries(file.users ?? {})) users[id] = count(value);
  return { daily: count(file.daily), admins: file.admins === true, users, updatedAt: file.updatedAt, updatedBy: file.updatedBy };
}

/** The account's questions a day, or null when it has no limit. */
export function limitFor(user: AppUser, limits: AiLimits): number | null {
  if (user.id in limits.users) return limits.users[user.id];
  if (user.permissionType === "super_admin" && !limits.admins) return null;
  return limits.daily;
}

const cairoDay = (at: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(at);

type ChatFile = { messages?: { role?: string; at?: string; status?: string }[] };

/** Questions the user asked today (Cairo), on any site or in the app; a question the AI failed to answer isn't counted. */
export async function questionsToday(userId: string, now = new Date()): Promise<number> {
  const today = cairoDay(now);
  // Only chats written in the last day can hold today's questions.
  const since = now.getTime() - 26 * 3_600_000;
  const files = (await listFiles(`_ai/chats/${userId}/`)).filter((f) => f.key.endsWith(".json") && (f.lastModified?.getTime() ?? now.getTime()) >= since);
  const chats = await Promise.all(files.map((f) => readJson<ChatFile>(f.key).catch(() => null)));
  let asked = 0;
  for (const chat of chats) {
    const messages = chat?.messages ?? [];
    messages.forEach((m, i) => {
      if (m.role !== "user" || !m.at || cairoDay(new Date(m.at)) !== today) return;
      if (messages[i + 1]?.role === "assistant" && messages[i + 1].status === "error") return;
      asked += 1;
    });
  }
  return asked;
}

/** Whether the user may ask one more question today: `limit` null = no limit. */
export async function aiAllowance(user: AppUser): Promise<{ allowed: boolean; limit: number | null; used: number }> {
  const limit = limitFor(user, await readAiLimits());
  if (limit === null) return { allowed: true, limit, used: 0 };
  const used = await questionsToday(user.id);
  return { allowed: used < limit, limit, used };
}
