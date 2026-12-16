"use client";

import { useEffect, useState } from "react";
import { APP_NAME } from "@/lib/brand";

function clockParts(date: Date, timezone: string) {
  return {
    clock: new Intl.DateTimeFormat("fr-CA", {
      timeZone: timezone, hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).format(date),
    dateLabel: new Intl.DateTimeFormat("fr-CA", {
      timeZone: timezone, weekday: "long", day: "numeric", month: "long",
    }).format(date),
  };
}

export function BroadcastHeader({ timezone }: { timezone: string }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    // Update on minute boundaries without repainting the display every second.
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      setNow(new Date());
      timer = setTimeout(tick, 60_000 - (Date.now() % 60_000));
    };
    timer = setTimeout(tick, 60_000 - (Date.now() % 60_000));
    return () => clearTimeout(timer);
  }, []);

  const formatted = clockParts(now, timezone);
  return (
    <header className="nr-header">
      <div className="nr-brand">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/livegrid.svg" alt="" className="nr-mark" />
        <h1 className="nr-brand-name">{APP_NAME}</h1>
      </div>
      <div className="nr-clock-block" title={timezone}>
        <span className="nr-date" suppressHydrationWarning>{formatted.dateLabel}</span>
        <time className="nr-clock" suppressHydrationWarning>{formatted.clock}</time>
      </div>
    </header>
  );
}
