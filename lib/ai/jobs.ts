import "server-only";
import { randomUUID } from "node:crypto";
import type { AppUser } from "@/lib/auth/types";
import { listFiles, readJson, removeFiles, writeJson } from "@/lib/data/data-store";

/**
 * The AI chat on the data server (the same one as ns-main-dashboard's). The site writes a question to `_ai/jobs/<id>.json` and keeps
 * each user's conversations in `_ai/chats/<user id>/<chat id>.json`; the AI worker (ns-pulling-data
 * agent on the PC) answers in `_ai/answers/<id>.json` while it works (steps, partial text), then writes
 * the answer into the chat. `_ai/worker.json` is its heartbeat; `_ai/settings.json` picks the engine.
 * Stop: `_ai/cancel/<id>.json` — the worker stops the answer and keeps what was written so far.
 *
 * Every page of every ns project has the chat too: a question asked from a page carries that page (project, path,
 * title, what it shows now), so the AI answers about it and suggests decisions. The chat keeps the page it was
 * started from, and each page lists its own chats.
 */
export const AI_PREFIX = "_ai/";
/** This site, as the AI's knowledge pages name it (projects/<project>.md in ns-pulling-data). */
export const PROJECT = "ns-sales-rep-commissions";
/** Heartbeat older than this: the worker is off (PC off, Ollama / Claude Code missing). */
const ONLINE_MS = 75_000;
export const MAX_QUESTION = 2_000;
const MAX_TURNS = 8;
/** Chats listed at most (newest first). */
const MAX_CHATS = 150;
/** What a page shows, sent with a question: enough for the AI to know the figures on screen. */
const MAX_VIEW = 15_000;

export type AiEngine = "local" | "claude";
export type ChatTurn = { role: "user" | "assistant"; content: string };
export type AiStep = { at: string; text: string };
export type AiAnswer = {
  id: string;
  status: "queued" | "running" | "done" | "error" | "cancelled";
  text: string;
  steps: AiStep[];
  error?: string;
  startedAt?: string;
  finishedAt?: string;
  model?: string;
};
export type AiWorker = { online: boolean; model: string | null; busy: boolean; at: string | null };
export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  at: string;
  jobId?: string;
  status?: "pending" | "done" | "error" | "cancelled";
  model?: string;
  steps?: string[];
};
export type ChatOwner = { id: string; name: string; email: string };
/** The page a chat was started from. */
export type ChatPage = { project: string; path: string; title: string };
/**
 * The page a question is asked from, as the browser sees it now: its path without the locale, its address query
 * (filters kept there), its title and `view`, the page's visible text.
 */
export type PageView = { path: string; query: string; title: string; view: string };
export type AiChat = {
  id: string;
  user: ChatOwner;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
  page?: ChatPage;
};
export type AiChatSummary = { id: string; user: ChatOwner; title: string; updatedAt: string; count: number; page?: ChatPage };

/**
 * AI mode: super admins, and the accounts given it in the main dashboard's Settings | Users (extra features → AI
 * mode, saved as "feature:aiMode" in the shared profile's allowed pages).
 */
export function canUseAi(user: AppUser): boolean {
  return user.active && (user.permissionType === "super_admin" || user.allowedPages.includes("feature:aiMode"));
}

export const isAiAdmin = (user: AppUser) => user.active && user.permissionType === "super_admin";

type WorkerFile = { at?: string; model?: string; busy?: boolean };

export async function workerStatus(): Promise<AiWorker> {
  const file = await readJson<WorkerFile>(`${AI_PREFIX}worker.json`).catch(() => null);
  const at = file?.at ?? null;
  const online = Boolean(at && Date.now() - Date.parse(at) < ONLINE_MS);
  return { online, model: file?.model ?? null, busy: Boolean(file?.busy), at };
}

/** The engine chosen in the main dashboard's Settings → General → AI engine. */
export async function readAiEngine(): Promise<AiEngine> {
  const file = await readJson<{ engine?: string }>(`${AI_PREFIX}settings.json`).catch(() => null);
  return file?.engine === "claude" ? "claude" : "local";
}

const SAFE = /^[\w-]{1,80}$/;
const chatKey = (userId: string, chatId: string) => `${AI_PREFIX}chats/${userId}/${chatId}.json`;
/** A page's path as the chats keep it: "/customers-b2b" (no locale, no query). */
export const pagePath = (path: string) => ("/" + String(path ?? "").split("?")[0].split("/").filter(Boolean).join("/")).slice(0, 200);
const samePage = (a: ChatPage | undefined, path: string) => a?.project === PROJECT && a.path === path;
const newId = () => `${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}-${randomUUID().slice(0, 8)}`;

export async function readChat(userId: string, chatId: string): Promise<AiChat | null> {
  if (!SAFE.test(userId) || !SAFE.test(chatId)) return null;
  return readJson<AiChat>(chatKey(userId, chatId)).catch(() => null);
}

/** Conversations of one user, or of everyone (userId null), newest first; `page`: only the chats of that page. */
export async function listChats(userId: string | null, page: string | null = null): Promise<AiChatSummary[]> {
  if (userId !== null && !SAFE.test(userId)) return [];
  const files = (await listFiles(`${AI_PREFIX}chats/${userId ? `${userId}/` : ""}`))
    .filter((f) => f.key.endsWith(".json"))
    .sort((a, b) => (b.lastModified?.getTime() ?? 0) - (a.lastModified?.getTime() ?? 0))
    .slice(0, MAX_CHATS);
  const chats = await Promise.all(files.map((f) => readJson<AiChat>(f.key).catch(() => null)));
  return chats
    .filter((c): c is AiChat => Boolean(c?.id) && (page === null || samePage(c!.page, page)))
    .map((c) => ({ id: c.id, user: c.user, title: c.title, updatedAt: c.updatedAt, count: c.messages.length, page: c.page }));
}

/**
 * Adds a question to a chat (a new one when chatId is null), queues it, and returns the ids. `view`: the page it is
 * asked from (null on the home page's chat), stored on a new chat and sent to the AI with the question.
 */
export async function ask(
  user: AppUser,
  question: string,
  chatId: string | null,
  locale: string,
  view: PageView | null,
): Promise<{ jobId: string; chat: AiChat } | null> {
  const now = new Date().toISOString();
  const owner: ChatOwner = { id: user.id, name: user.name, email: user.email };
  let chat = chatId ? await readChat(user.id, chatId) : null;
  if (chatId && !chat) return null;
  const page = view
    ? {
        project: PROJECT,
        path: pagePath(view.path),
        query: String(view.query ?? "").replace(/^\?/, "").slice(0, 1_000),
        title: String(view.title ?? "").trim().slice(0, 120),
        view: String(view.view ?? "").trim().slice(0, MAX_VIEW),
      }
    : null;
  chat ??= {
    id: newId(),
    user: owner,
    title: question.slice(0, 80),
    createdAt: now,
    updatedAt: now,
    messages: [],
    ...(page ? { page: { project: page.project, path: page.path, title: page.title } } : {}),
  };
  const history = chat.messages
    .filter((m) => m.content && m.status !== "error" && m.status !== "pending")
    .slice(-MAX_TURNS)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4_000) }));
  const jobId = newId();
  chat.messages.push({ role: "user", content: question, at: now }, { role: "assistant", content: "", at: now, jobId, status: "pending" });
  chat.updatedAt = now;
  await writeJson(chatKey(user.id, chat.id), chat);
  await writeJson(`${AI_PREFIX}jobs/${jobId}.json`, {
    id: jobId,
    at: now,
    locale,
    engine: await readAiEngine(),
    chatId: chat.id,
    user: { id: user.id, email: user.email, name: user.name, permission: user.permissionType },
    // What the user may see: the AI keeps its answers inside it.
    scope: { by: user.branchFilterType, branches: user.branches, salesReps: user.salesReps },
    page,
    question,
    history,
  });
  return { jobId, chat };
}

const JOB = /^[0-9]{14}-[0-9a-f]{8}$/;

export async function readAnswer(id: string): Promise<AiAnswer | null> {
  if (!JOB.test(id)) return null;
  const answer = await readJson<AiAnswer>(`${AI_PREFIX}answers/${id}.json`).catch(() => null);
  return answer ?? { id, status: "queued", text: "", steps: [] };
}

/**
 * Stops a question: a question the worker hasn't picked up is simply withdrawn (and marked stopped in
 * the chat); one being answered gets a stop request the worker sees within seconds.
 */
export async function cancelJob(chatOwner: string, chatId: string, jobId: string, by: AppUser): Promise<boolean> {
  if (!JOB.test(jobId)) return false;
  const chat = await readChat(chatOwner, chatId);
  const message = chat?.messages.find((m) => m.jobId === jobId);
  if (!chat || !message || message.status !== "pending") return false;
  await writeJson(`${AI_PREFIX}cancel/${jobId}.json`, { at: new Date().toISOString(), by: by.email });
  const queued = (await listFiles(`${AI_PREFIX}jobs/${jobId}.json`)).length > 0;
  if (queued) {
    await removeFiles([`${AI_PREFIX}jobs/${jobId}.json`]);
    message.status = "cancelled";
    chat.updatedAt = new Date().toISOString();
    await writeJson(chatKey(chatOwner, chatId), chat);
    await writeJson(`${AI_PREFIX}answers/${jobId}.json`, { id: jobId, status: "cancelled", text: "", steps: [] });
  }
  return true;
}
