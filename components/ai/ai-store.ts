"use client";

import { useSyncExternalStore } from "react";
import type { AiAnswer, AiChat } from "@/lib/ai/jobs";

/**
 * AI mode's state in the browser, shared by every launcher on the page (the light and dark home pages
 * each render one): whether AI mode is on (remembered in this browser), the open chat (saved on the
 * data server) and the live answer being written.
 */
type State = {
  on: boolean;
  chat: AiChat | null;
  /** The answer being written for a pending message of the open chat (by job id). */
  live: Record<string, AiAnswer | null>;
  notice: "limit" | "offline" | "error" | "timeout" | "notFound" | null;
};

const KEY = "ns-ai-mode";
let state: State = { on: false, chat: null, live: {}, notice: null };
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    state = { ...state, on: window.localStorage.getItem(KEY) === "1" };
  } catch {
    // Storage blocked: AI mode simply starts off.
  }
}

function set(next: Partial<State>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  load();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const SERVER: State = { on: false, chat: null, live: {}, notice: null };

export function useAiState(): State {
  return useSyncExternalStore(subscribe, () => (load(), state), () => SERVER);
}

export function setAiMode(on: boolean) {
  try {
    window.localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // Not remembered; still switches for this visit.
  }
  set({ on });
}

export const openChat = (chat: AiChat | null) => set({ chat, live: {}, notice: null });
export const setLive = (jobId: string, answer: AiAnswer | null) => set({ live: { ...state.live, [jobId]: answer } });
export const setNotice = (notice: State["notice"]) => set({ notice });
export const currentChat = () => state.chat;
