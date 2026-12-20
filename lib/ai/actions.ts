"use server";

import { requireUser } from "@/lib/auth/dal";
import {
  ask,
  canUseAi,
  cancelJob,
  isAiAdmin,
  listChats,
  MAX_QUESTION,
  pagePath,
  readAnswer,
  readChat,
  workerStatus,
  type AiAnswer,
  type AiChat,
  type AiChatSummary,
  type AiWorker,
  type PageView,
} from "./jobs";
import { aiAllowance } from "./limit";

async function aiUser() {
  const user = await requireUser();
  if (!canUseAi(user)) throw new Error("forbidden");
  return user;
}

/**
 * Only super admins see which engine answers (model names). Everyone else gets the answers alone: how the data is
 * read and worked out stays private (the AI itself is told the same, see ns-pulling-data agent/ai/engine.py).
 */
function withoutModel<T extends { model?: string | null }>(value: T, admin: boolean): T {
  if (admin) return value;
  const rest = { ...value };
  delete rest.model;
  return rest;
}

function chatForViewer(chat: AiChat | null, admin: boolean): AiChat | null {
  return chat && !admin ? { ...chat, messages: chat.messages.map((m) => withoutModel(m, false)) } : chat;
}

export async function aiStatus(): Promise<AiWorker & { admin: boolean; userId: string }> {
  const user = await aiUser();
  const admin = isAiAdmin(user);
  const status = await workerStatus();
  return { ...status, model: admin ? status.model : null, admin, userId: user.id };
}

/**
 * Asks in a chat (chatId null = a new chat). `locale`: the page's language (no root params in an action).
 * `view`: the page asked from (null on the home page's chat).
 */
export async function askAi(
  question: string,
  chatId: string | null,
  locale: string,
  view: PageView | null = null,
): Promise<{ id: string; chat: AiChat } | { error: "empty" | "limit" | "offline" | "notFound" }> {
  const user = await aiUser();
  const text = String(question ?? "").trim().slice(0, MAX_QUESTION);
  if (!text) return { error: "empty" };
  if (!(await aiAllowance(user)).allowed) return { error: "limit" };
  if (!(await workerStatus()).online) return { error: "offline" };
  const res = await ask(user, text, chatId ? String(chatId) : null, locale === "ar" ? "ar" : "en", view && typeof view === "object" ? view : null);
  return res ? { id: res.jobId, chat: chatForViewer(res.chat, isAiAdmin(user))! } : { error: "notFound" };
}

export async function pollAi(id: string): Promise<AiAnswer | null> {
  const user = await aiUser();
  const answer = await readAnswer(String(id ?? ""));
  return answer && withoutModel(answer, isAiAdmin(user));
}

/** The user's own chats; `all` (super admins): every user's chats. `page`: only the chats started from that page. */
export async function aiChats(scope: "mine" | "all", page: string | null = null): Promise<AiChatSummary[]> {
  const user = await aiUser();
  return listChats(scope === "all" && isAiAdmin(user) ? null : user.id, page === null ? null : pagePath(page));
}

/** One chat: the user's own, or anyone's for super admins. */
export async function aiChat(userId: string, chatId: string): Promise<AiChat | null> {
  const user = await aiUser();
  if (userId !== user.id && !isAiAdmin(user)) return null;
  return chatForViewer(await readChat(String(userId), String(chatId)), isAiAdmin(user));
}

/** Stops a question in a chat: the asker's own, or anyone's for super admins. */
export async function stopAi(userId: string, chatId: string, jobId: string): Promise<boolean> {
  const user = await aiUser();
  if (userId !== user.id && !isAiAdmin(user)) return false;
  return cancelJob(String(userId), String(chatId), String(jobId), user);
}
