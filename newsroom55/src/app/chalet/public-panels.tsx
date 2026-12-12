"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BroadcastHeader } from "@/components/newsroom/BroadcastHeader";
import { CATEGORY_SHORT } from "@/lib/news/classify";
import { formatNewsTime } from "@/lib/time";
import type { PublicChaletDesk } from "@/lib/chalet-public";
import { ScreenToggle } from "@/components/ski/ScreenToggle";
import styles from "./public-panels.module.css";

const zone = "America/Montreal";
const formatter = new Intl.NumberFormat("fr-CA", {maximumFractionDigits: 2});
const pct = new Intl.NumberFormat("fr-CA", {minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "exceptZero"});

export function ChaletNewsDesk({children, audioControl, connected}: {children: ReactNode; audioControl: ReactNode; connected: boolean}) {
  const [data, setData] = useState<PublicChaletDesk>();
  const list = useRef<HTMLDivElement>(null);
  const headlineKey = data?.headlines.map(({id}) => id).join(",");
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: AbortController | undefined;
    async function refresh() {
      if (stopped) return;
      if (!document.hidden) {
        request = new AbortController();
        try {
          const response = await fetch("/api/chalet/public", {signal: request.signal});
          if (!response.ok) throw new Error("Unavailable");
          const next: PublicChaletDesk = await response.json();
          if (!stopped) setData(next);
        } catch { /* Keep the last public snapshot while offline. */ }
      }
      if (!stopped) timer = setTimeout(refresh, 45_000);
    }
    void refresh();
    return () => { stopped = true; clearTimeout(timer); request?.abort(); };
  }, []);
  useEffect(() => {
    const element = list.current;
    if (!element || !headlineKey || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => {
      if (document.hidden || element.matches(":focus-within, :hover")) return;
      const end = element.scrollHeight - element.clientHeight;
      if (end > 0) element.scrollTo({top: element.scrollTop >= end - 4 ? 0 : Math.min(end, element.scrollTop + element.clientHeight * .7), behavior: "smooth"});
    }, 8_000);
    return () => clearInterval(timer);
  }, [headlineKey]);

  return <main className={`nr-board ${styles.desk} ${data?.alert ? "has-breaking-banner" : ""}`}>
    <BroadcastHeader timezone={zone} />
    <section className={`nr-tv ${styles.video}`} aria-label="Chaînes en direct">{children}</section>
    <aside className="nr-right-rail">
      <section className="nr-news">
        <div className="nr-section-head"><h2>Fil de nouvelles</h2><span className="nr-kicker">Médias publics</span></div>
        <div className="nr-headlines" ref={list} tabIndex={0} aria-label="Manchettes publiques">
          {data?.headlines.length ? data.headlines.map((story) => <div key={story.id} className={`nr-headline ${styles.headline}`}>
            <span className="nr-cat"><i aria-hidden />{CATEGORY_SHORT[story.category] ?? story.category}</span>
            <span className="nr-hl-title">{story.title}<small>{story.source}</small></span>
            <span className="nr-time">{formatNewsTime(story.published_at, zone)}</span>
          </div>) : <p className="nr-empty-news">En attente des manchettes publiques.</p>}
        </div>
      </section>
    </aside>
    {data?.alert ? <div className="nr-breaking"><div className={`nr-breaking-bar ${data.alert.priority === "IMPORTANT" ? "important" : ""}`}>
      <span className="nr-breaking-kicker">{data.alert.priority === "BREAKING" ? "ALERTE" : "IMPORTANT"}</span>
      <span className="nr-breaking-title">{data.alert.title}</span><span className="nr-meta">{data.alert.source}</span>
    </div></div> : null}
    <section className={`nr-ticker ${styles.market}`} aria-label="Indices de marché publics">
      <div className="nr-ticker-label"><strong>Marchés</strong><span>Indices publics</span></div>
      <div className={styles.quotes}>{data?.market.length ? data.market.map((quote) => <div key={quote.symbol} className={styles.quote}>
        <strong>{quote.name}</strong><span>{formatter.format(quote.price)}</span><span className={quote.changePct == null || !quote.changePct ? "" : quote.changePct > 0 ? styles.up : styles.down}>{quote.changePct == null ? "n/d" : `${pct.format(quote.changePct)} %`}</span>
      </div>) : <span>En attente des cours publics</span>}</div>
    </section>
    <footer className={`nr-status ${styles.status}`}><span>{connected ? "CHALET · EN DIRECT" : "RECONNEXION…"}</span><div className={styles.controls}>{audioControl}<ScreenToggle /></div></footer>
  </main>;
}
