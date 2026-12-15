"use client";

import {
  ArrowUpIcon,
  BotIcon,
  BrainCircuitIcon,
  CheckIcon,
  EyeIcon,
  LightbulbIcon,
  LoaderCircleIcon,
  MessagesSquareIcon,
  SquareIcon,
  SquarePenIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { aiChat, aiChats, aiStatus, askAi, pollAi, stopAi } from "@/lib/ai/actions";
import type { AiAnswer, AiChatSummary, AiWorker, ChatMessage, PageView } from "@/lib/ai/jobs";
import { cn } from "@/lib/utils";
import { currentChat, openChat, setLive, setNotice, useAiState } from "./ai-store";
import { AiText } from "./ai-text";

const POLL_MS = 1500;
/** A local model can take a few minutes; past this the answer is given up. */
const GIVE_UP_MS = 15 * 60_000;

type Status = AiWorker & { admin: boolean; userId: string };
/** Ready questions on a page's chat: one press asks the AI about the page. */
const SUGGESTIONS = ["insights", "decisions", "risks"] as const;

/** The page the chat is open on: its path (no locale) and a reader of what it shows when a question is asked. */
export type ChatOnPage = { path: string; read: () => PageView };

/**
 * The AI chat: the open conversation (saved on the data server), the list of chats, and the input.
 * `page`: the chat on a page (every page but the home); questions carry the page and the list shows its chats.
 */
export function AiChat({ open, page = null }: { open: boolean; page?: ChatOnPage | null }) {
  // On a page it is Naguib Code with a robot; the home page keeps the brain.
  const Icon = page ? BotIcon : BrainCircuitIcon;
  const t = useTranslations("ai");
  const locale = useLocale();
  const { chat, live, notice } = useAiState();
  const [status, setStatus] = useState<Status | null>(null);
  const [view, setView] = useState<"chat" | "list">("chat");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const pending = chat?.messages.find((m) => m.role === "assistant" && m.status === "pending" && m.jobId) ?? null;
  const readOnly = Boolean(chat && status && chat.user.id !== status.userId);
  const busy = sending || Boolean(pending);
  const offline = status !== null && !status.online;

  // The AI computer's status, while the panel is open.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const check = () => aiStatus().then((s) => alive && setStatus(s)).catch(() => alive && setStatus(null));
    check();
    const timer = window.setInterval(check, 20_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [open]);

  // Follow the open chat's unanswered question until the worker has written the answer into the chat.
  const pendingJob = pending?.jobId ?? null;
  const chatOwner = chat?.user.id ?? null;
  const chatId = chat?.id ?? null;
  useEffect(() => {
    if (!open || !pendingJob || !chatOwner || !chatId) return;
    let alive = true;
    const started = Date.now();
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
    (async () => {
      while (alive) {
        await wait(POLL_MS);
        if (!alive) return;
        const answer = await pollAi(pendingJob).catch(() => null);
        if (!alive) return;
        setLive(pendingJob, answer);
        if (answer?.status === "done" || answer?.status === "error" || answer?.status === "cancelled") {
          // The worker writes the answer into the chat right after: read the chat back.
          for (let i = 0; i < 8 && alive; i++) {
            const saved = await aiChat(chatOwner, chatId).catch(() => null);
            if (saved && saved.messages.find((m) => m.jobId === pendingJob)?.status !== "pending") {
              if (currentChat()?.id === chatId) openChat(saved);
              return;
            }
            await wait(1000);
          }
          return;
        }
        if (Date.now() - started > GIVE_UP_MS) return setNotice("timeout");
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, pendingJob, chatOwner, chatId]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [chat, live]);

  async function stop() {
    if (!pending?.jobId || !chat || stopping) return;
    setStopping(true);
    try {
      await stopAi(chat.user.id, chat.id, pending.jobId);
    } finally {
      setStopping(false);
    }
  }

  async function send(question: string) {
    const text = question.trim();
    if (!text || busy || readOnly) return;
    setSending(true);
    setNotice(null);
    try {
      const res = await askAi(text, chat?.id ?? null, locale, page ? page.read() : null);
      if ("error" in res) setNotice(res.error === "offline" ? "offline" : res.error === "notFound" ? "notFound" : "error");
      else {
        setDraft("");
        openChat(res.chat);
      }
    } catch {
      setNotice("error");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b px-4 pt-4 pb-3 sm:px-5">
        <span className="relative flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-amber-400 text-white shadow-[0_8px_24px_-8px_rgb(168_85_247/0.8)]">
          <Icon aria-hidden className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{page ? t("page.title") : t("title")}</p>
          <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
            <span className={cn("size-2 shrink-0 rounded-full", status === null ? "bg-muted-foreground/40" : status.online ? "bg-emerald-500" : "bg-red-500")} />
            {status === null ? t("status.checking") : status.online ? (status.model ? t("status.online", { model: status.model }) : t("status.onlinePlain")) : t("status.offline")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setView(view === "list" ? "chat" : "list")}
          aria-pressed={view === "list"}
          className={cn("flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs hover:bg-muted", view === "list" ? "bg-muted text-foreground" : "text-muted-foreground")}
        >
          <MessagesSquareIcon aria-hidden className="size-3.5" />
          {t("chats.button")}
        </button>
        <button
          type="button"
          onClick={() => {
            openChat(null);
            setView("chat");
          }}
          className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-muted"
        >
          <SquarePenIcon aria-hidden className="size-3.5" />
          {t("newChat")}
        </button>
      </div>

      {view === "list" ? (
        <ChatList
          page={page?.path ?? null}
          admin={Boolean(status?.admin)}
          activeId={chat?.id ?? null}
          onPick={async (item) => {
            const loaded = await aiChat(item.user.id, item.id).catch(() => null);
            if (loaded) openChat(loaded);
            setView("chat");
          }}
        />
      ) : (
        <>
          <div ref={listRef} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 sm:px-5">
            {readOnly && chat ? (
              <div className="flex items-center gap-2 self-center">
                <p className="flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
                  <EyeIcon aria-hidden className="size-3.5" />
                  {t("chats.readOnly", { name: chat.user.name })}
                </p>
                {pending ? (
                  <button type="button" onClick={stop} disabled={stopping} className="flex items-center gap-1 rounded-full border px-3 py-1 text-xs hover:bg-muted disabled:opacity-50">
                    <SquareIcon aria-hidden className="size-3 fill-current" />
                    {t("stop")}
                  </button>
                ) : null}
              </div>
            ) : null}
            {!chat || chat.messages.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 py-6 text-center">
                <p className="max-w-sm text-sm text-muted-foreground">{page ? t("page.intro") : t("intro")}</p>
                {page ? (
                  <div className="flex w-full max-w-sm flex-col gap-2">
                    {SUGGESTIONS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        disabled={busy || offline}
                        onClick={() => send(t(`page.suggest.${key}`))}
                        className="flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-start text-sm transition-colors hover:border-violet-400/60 hover:bg-violet-500/5 disabled:opacity-50"
                      >
                        <LightbulbIcon aria-hidden className="size-4 shrink-0 text-violet-500" />
                        {t(`page.suggest.${key}`)}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : (
              chat.messages.map((m, i) => <Message key={`${i}-${m.jobId ?? ""}`} message={m} live={m.jobId ? live[m.jobId] : undefined} icon={Icon} />)
            )}
            {notice ? (
              <p className="rounded-xl border border-red-500/30 bg-red-500/5 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">{t(`errors.${notice}`)}</p>
            ) : null}
          </div>

          {readOnly ? null : (
            <form
              className="border-t p-3 sm:p-4"
              onSubmit={(e) => {
                e.preventDefault();
                send(draft);
              }}
            >
              {offline ? <p className="mb-2 text-xs text-red-600 dark:text-red-400">{t("offlineHint")}</p> : null}
              <div className="flex items-end gap-2 rounded-2xl border bg-card p-2 focus-within:border-violet-400/70 focus-within:ring-3 focus-within:ring-violet-500/15">
                <textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      send(draft);
                    }
                  }}
                  rows={2}
                  maxLength={2000}
                  placeholder={t("placeholder")}
                  aria-label={t("placeholder")}
                  className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-1.5 py-1 text-sm outline-none placeholder:text-muted-foreground"
                />
                {pending ? (
                  <button
                    type="button"
                    onClick={stop}
                    disabled={stopping}
                    aria-label={t("stop")}
                    title={t("stop")}
                    className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-foreground text-background shadow-sm transition-opacity disabled:opacity-50"
                  >
                    {stopping ? <LoaderCircleIcon aria-hidden className="size-4 animate-spin" /> : <SquareIcon aria-hidden className="size-3.5 fill-current" />}
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={busy || offline || !draft.trim()}
                    aria-label={t("send")}
                    className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white shadow-sm transition-opacity disabled:opacity-40"
                  >
                    {sending ? <LoaderCircleIcon aria-hidden className="size-4 animate-spin" /> : <ArrowUpIcon aria-hidden className="size-4" />}
                  </button>
                )}
              </div>
              <p className="mt-1.5 text-center text-[11px] text-muted-foreground">{t("disclaimer")}</p>
            </form>
          )}
        </>
      )}
    </div>
  );
}

/** The user's chats (on a page: the chats started from it); super admins can switch to every user's chats. */
function ChatList({
  page,
  admin,
  activeId,
  onPick,
}: {
  page: string | null;
  admin: boolean;
  activeId: string | null;
  onPick: (item: AiChatSummary) => void;
}) {
  const t = useTranslations("ai.chats");
  const locale = useLocale();
  const [scope, setScope] = useState<"mine" | "all">("mine");
  const [result, setResult] = useState<{ scope: string; items: AiChatSummary[] } | null>(null);
  const items = result?.scope === scope ? result.items : null;

  useEffect(() => {
    let alive = true;
    aiChats(scope, page)
      .then((list) => alive && setResult({ scope, items: list }))
      .catch(() => alive && setResult({ scope, items: [] }));
    return () => {
      alive = false;
    };
  }, [scope, page]);

  const when = (iso: string) =>
    new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Cairo" }).format(new Date(iso));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {admin ? (
        <div className="flex gap-1 border-b px-4 py-2 sm:px-5">
          {(["mine", "all"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setScope(key)}
              aria-pressed={scope === key}
              className={cn("rounded-lg px-3 py-1.5 text-xs font-medium", scope === key ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {t(key)}
            </button>
          ))}
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-3 sm:p-4">
        {items === null ? (
          <p className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <LoaderCircleIcon aria-hidden className="size-4 animate-spin" />
            {t("loading")}
          </p>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          items.map((item) => (
            <button
              key={`${item.user.id}/${item.id}`}
              type="button"
              onClick={() => onPick(item)}
              className={cn(
                "flex flex-col gap-0.5 rounded-xl border px-3.5 py-2.5 text-start transition-colors hover:border-violet-400/60 hover:bg-violet-500/5",
                item.id === activeId && "border-violet-500/60 bg-violet-500/5",
              )}
            >
              <span className="line-clamp-1 text-sm font-medium">{item.title}</span>
              <span className="text-xs text-muted-foreground">
                {scope === "all" ? `${item.user.name} · ` : ""}
                {when(item.updatedAt)} · {t("questions", { count: Math.ceil(item.count / 2) })}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}

function Message({
  message,
  live,
  icon: Icon,
}: {
  message: ChatMessage;
  live: AiAnswer | null | undefined;
  icon: typeof BrainCircuitIcon;
}) {
  const t = useTranslations("ai");
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-2xl rounded-ee-md bg-gradient-to-br from-violet-600 to-fuchsia-600 px-3.5 py-2 text-sm whitespace-pre-line text-white">
          {message.content}
        </p>
      </div>
    );
  }
  if (message.status === "error" || live?.status === "error") {
    return <p className="rounded-xl border border-red-500/30 bg-red-500/5 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">{t("errors.error")}</p>;
  }
  const cancelled = message.status === "cancelled" || live?.status === "cancelled";
  const done = message.status !== "pending" || cancelled;
  const steps = done ? (message.steps ?? []) : (live?.steps ?? []).map((s) => s.text);
  const shown = steps.length || done ? steps : [live?.status === "running" ? t("thinking") : t("queued")];
  const text = done && !cancelled ? message.content : message.content || (live?.text ?? "");
  return (
    <div className="flex gap-2.5">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-amber-400 text-white">
        <Icon aria-hidden className="size-3.5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {shown.length ? (
          <ol className="flex flex-col gap-1 text-xs text-muted-foreground">
            {shown.map((step, i) => {
              const current = !done && i === shown.length - 1;
              return (
                <li key={i} className="flex items-center gap-1.5">
                  {current ? <LoaderCircleIcon aria-hidden className="size-3 animate-spin text-violet-500" /> : <CheckIcon aria-hidden className="size-3 text-emerald-500" />}
                  {step}
                </li>
              );
            })}
          </ol>
        ) : null}
        {text ? <AiText text={text} className={done ? undefined : "opacity-80"} /> : null}
        {cancelled ? (
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <SquareIcon aria-hidden className="size-3 fill-current" />
            {t("stopped")}
          </p>
        ) : done && message.model ? (
          <p className="text-[11px] text-muted-foreground">{message.model}</p>
        ) : null}
      </div>
    </div>
  );
}
