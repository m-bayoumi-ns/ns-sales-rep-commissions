"use client";

import { createContext, useContext, useEffect } from "react";

/**
 * Page-level loading for the seller's app: a page still loading its data shows only the app's loader (the NS mark
 * in a spinning ring) — no month bar, no half-built cards. The page reports it with usePageLoading; the shell reads it.
 */
export const PageLoadingContext = createContext<(loading: boolean) => void>(() => {});

export function usePageLoading(loading: boolean) {
  const set = useContext(PageLoadingContext);
  useEffect(() => {
    set(loading);
    return () => set(false);
  }, [loading, set]);
}

export function PageLoader() {
  return (
    <div aria-busy className="flex min-h-[65vh] items-center justify-center">
      <span className="relative flex size-14 items-center justify-center">
        <span aria-hidden className="absolute inset-0 rounded-full border-[2.5px] border-primary/15" />
        <span aria-hidden className="absolute inset-0 animate-spin rounded-full border-[2.5px] border-transparent border-t-primary [animation-duration:1.1s]" />
        <span
          aria-hidden
          className="size-7 bg-primary"
          style={{ mask: "url(/brand/ns-mark.png) center / contain no-repeat", WebkitMask: "url(/brand/ns-mark.png) center / contain no-repeat" }}
        />
      </span>
    </div>
  );
}
