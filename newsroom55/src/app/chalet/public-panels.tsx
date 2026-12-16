"use client";
import { useEffect, useState, type ReactNode } from "react";
import { BroadcastHeader } from "@/components/newsroom/BroadcastHeader";
import { EditorialTimeline } from "@/components/newsroom/EditorialTimeline";
import type { PublicChaletDesk } from "@/lib/chalet-public";
import { ScreenToggle } from "@/components/ski/ScreenToggle";
import styles from "./public-panels.module.css";

const zone = "America/Montreal";
const formatter = new Intl.NumberFormat("fr-CA", {maximumFractionDigits: 2});
const pct = new Intl.NumberFormat("fr-CA", {minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: "exceptZero"});

export function ChaletNewsDesk({children, audioControl, connected}: {children: ReactNode; audioControl: ReactNode; connected: boolean}) {
  const [data, setData] = useState<PublicChaletDesk>();
  const [now, setNow] = useState(() => Date.now());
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
          if (!stopped) { setData(next); setNow(Date.now()); }
        } catch { /* Keep the last public snapshot while offline. */ }
      }
      if (!stopped) timer = setTimeout(refresh, 45_000);
    }
    void refresh();
    return () => { stopped = true; clearTimeout(timer); request?.abort(); };
  }, []);
  return <main className={`nr-board ${styles.desk}`}>
    <BroadcastHeader timezone={zone} />
    <section className={`nr-tv ${styles.video}`} aria-label="Chaînes en direct">{children}</section>
    <aside className="nr-right-rail">
      <section className="nr-news">
        <div className="nr-section-head"><h2>Fil de nouvelles</h2><span className="nr-kicker">Médias publics</span></div>
        <EditorialTimeline stories={data?.headlines ?? []} priority={data?.alert}
          timezone={zone} now={now} empty="En attente des manchettes publiques." />
      </section>
    </aside>
    <section className={`nr-ticker ${styles.market}`} aria-label="Indices de marché publics">
      <div className="nr-ticker-label"><strong>Marchés</strong><span>Indices publics</span></div>
      <div className={styles.quotes}>{data?.market.length ? data.market.map((quote) => <div key={quote.symbol} className={styles.quote}>
        <strong>{quote.name}</strong><span>{formatter.format(quote.price)}</span><span className={quote.changePct == null || !quote.changePct ? "" : quote.changePct > 0 ? styles.up : styles.down}>{quote.changePct == null ? "n/d" : `${pct.format(quote.changePct)} %`}</span>
      </div>) : <span>En attente des cours publics</span>}</div>
    </section>
    <footer className={`nr-status ${styles.status}`}><span>{connected ? "CHALET · EN DIRECT" : "RECONNEXION…"}</span><div className={styles.controls}>{audioControl}<ScreenToggle /></div></footer>
  </main>;
}
