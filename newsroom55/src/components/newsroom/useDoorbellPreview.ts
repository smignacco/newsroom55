"use client";
import { useEffect, useState } from "react";
import { DOORBELL_WINDOW_MS } from "@/lib/doorbell/window";

export function useDoorbellPreview() {
  const [eventId, setEventId] = useState<number | null>(null);
  useEffect(() => {
    const ac = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let expiration: ReturnType<typeof setTimeout> | undefined;
    const signal = ac.signal;
    let current: number | null = null;

    async function poll() {
      try {
        const response = await fetch("/api/doorbell", { cache: "no-store", signal });
        if (signal.aborted) return;
        if (response.status === 401 || response.status === 404) {
          setEventId(null);
          return;
        }
        if (response.ok) {
          const event = (await response.json()) as { until: number | null; remainingMs: number };
          if (signal.aborted) return;
          if (typeof event.until === "number" && Number.isFinite(event.until) &&
              event.remainingMs > 0 && event.remainingMs <= DOORBELL_WINDOW_MS) {
            if (event.until !== current) {
              clearTimeout(expiration);
              current = event.until;
              setEventId(event.until);
              expiration = setTimeout(() => {
                current = null;
                setEventId(null);
              }, event.remainingMs);
            }
          } else if (current !== null) {
            clearTimeout(expiration);
            current = null;
            setEventId(null);
          }
        }
      } catch {
        // An existing preview still expires locally; video is never held open.
      }
      if (!signal.aborted) timer = setTimeout(poll, 1800);
    }

    async function start() {
      const params = new URLSearchParams(location.hash.slice(1));
      const key = params.get("doorbell");
      if (key !== null) {
        params.delete("doorbell");
        const hash = params.size ? `#${params.toString()}` : "";
        history.replaceState(history.state, "", location.pathname + location.search + hash);
        if (!/^[a-f0-9]{64}$/.test(key)) return;
        try {
          const response = await fetch("/api/doorbell", {
            method: "POST", cache: "no-store", signal,
            headers: { "x-doorbell-display-key": key },
          });
          if (!response.ok) return;
        } catch { return; }
      }
      if (!signal.aborted) void poll();
    }

    void start();
    return () => {
      ac.abort();
      clearTimeout(timer);
      clearTimeout(expiration);
    };
  }, []);
  return eventId;
}
