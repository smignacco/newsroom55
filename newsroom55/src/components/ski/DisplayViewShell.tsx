"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { DisplayView } from "@/lib/control/display-view";
import { SkiGarceau } from "./SkiGarceau";

export function DisplayViewShell({ initial, children, showFullscreen = false }: {initial: DisplayView; children: ReactNode; showFullscreen?: boolean}) {
  const [view, setView] = useState(initial);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let active: AbortController | undefined;
    async function sync() {
      if (!document.hidden) {
        active = new AbortController();
        try {
          const response = await fetch("/api/display/view", {cache:"no-store", signal:active.signal});
          if (response.ok) {
            const next = (await response.json()).displayView;
            if (!stopped && (next === "newsroom" || next === "ski-garceau")) setView(next);
          }
        } catch { /* Keep the last successful view on brief connection loss. */ }
      }
      if (!stopped) timer = setTimeout(sync, 3500);
    }
    void sync();
    return () => { stopped = true; clearTimeout(timer); active?.abort(); };
  }, []);
  return view === "ski-garceau" ? <SkiGarceau showFullscreen={showFullscreen} /> : children;
}
