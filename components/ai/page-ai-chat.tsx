"use client";

import { BotIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { usePathname } from "@/i18n/navigation";
import type { PageView } from "@/lib/ai/jobs";
import { AiChat } from "./ai-chat";
import { currentChat, openChat } from "./ai-store";

/** The most of a page's text sent with a question (the server keeps the same limit). */
const MAX_VIEW = 15_000;

/**
 * What the page shows right now, for the AI: its title (the page's heading), the address query (filters) and the
 * visible text of the page's main area (cards, tables, filters as they are on screen).
 */
function readPage(path: string): PageView {
  const main = document.getElementById("main");
  const heading = main?.querySelector("h1")?.textContent?.trim();
  const text = (main?.innerText ?? "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  return { path, query: window.location.search, title: heading || document.title, view: text.slice(0, MAX_VIEW) };
}

/**
 * Naguib Code, the AI chat on every page, for the accounts with AI mode: a robot button on the page's right side
 * (above the Build button where there is one) opens the chat, which
 * answers about this page (insights and decisions on what it shows, with more from the data server and Odoo).
 * `hiddenOn`: pages with their own AI chat (the main dashboard's home).
 */
export function PageAiChat({ hiddenOn = [] }: { hiddenOn?: string[] }) {
  const t = useTranslations("ai");
  const path = usePathname();
  const [open, setOpen] = useState(false);

  // Another page: its own chats, not the one opened on the page before.
  useEffect(() => {
    const chat = currentChat();
    if (chat && chat.page?.path !== path) openChat(null);
  }, [path]);

  if (hiddenOn.includes(path)) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("page.open")}
        title={t("page.open")}
        className="fixed right-5 bottom-20 z-40 flex size-12 items-center justify-center rounded-full bg-[conic-gradient(from_180deg,#7c3aed,#db2777,#f59e0b,#7c3aed)] text-white shadow-[0_10px_30px_-8px_rgb(168_85_247/0.8)] transition hover:scale-105 print:hidden"
      >
        <span aria-hidden className="absolute inset-[3px] rounded-full bg-gradient-to-br from-[#1b1236] to-[#3b0f3a]" />
        <BotIcon aria-hidden className="relative size-6 drop-shadow-[0_0_8px_rgb(216_180_254/0.9)]" />
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-full gap-0 p-0 data-[side=right]:sm:max-w-xl">
          <SheetTitle className="sr-only">{t("page.title")}</SheetTitle>
          <SheetDescription className="sr-only">{t("page.intro")}</SheetDescription>
          <AiChat open={open} page={{ path, read: () => readPage(path) }} />
        </SheetContent>
      </Sheet>
    </>
  );
}
