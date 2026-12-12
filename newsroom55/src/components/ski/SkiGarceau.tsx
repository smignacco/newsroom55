"use client";

import { useEffect, useRef, useState } from "react";
import { GARCEAU_CAMERAS, GARCEAU_CONDITIONS, GARCEAU_WEBCAMS, garceauSnapshotUrl, type GarceauReport, type GarceauMetric } from "@/lib/ski/garceau-report";
import { ScreenToggle } from "./ScreenToggle";
import styles from "./ski.module.css";

const CAMERA_DWELL_MS = 30_000;
const DETAILS_PAGE_SIZE = 6;
const detailRank = [/horaire samedi/i, /horaire lundi/i, /^surface$/i, /48\s*h/i, /tapis/i, /enneigement/i];
function detailPriority(label: string) {
  const index = detailRank.findIndex(pattern => pattern.test(label));
  return index < 0 ? detailRank.length : index;
}

function WebcamSnapshot({camera}: {camera: (typeof GARCEAU_CAMERAS)[number]}) {
  const [time, setTime] = useState(() => Date.now());
  const [broken, setBroken] = useState(false);
  const src = garceauSnapshotUrl(camera.alias, time);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) setTime(Date.now());
    }, 120_000);
    return () => clearInterval(timer);
  }, []);
  return <>
    {/* Direct JPEG from the public provider; no Pi fetch or image proxy. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img key={src} src={src} alt={"Image fixe de la webcam · " + camera.name}
      referrerPolicy="no-referrer" onLoad={() => setBroken(false)} onError={() => setBroken(true)} />
    {broken && <p className={styles.snapshotError} role="status">Image indisponible</p>}
  </>;
}

export function SkiGarceau({showFullscreen = false}: {showFullscreen?: boolean}) {
  const [data, setData] = useState<{report: GarceauReport | null; stale: boolean} | null>(null);
  const [camera, setCamera] = useState<number>(0);
  const [rotate, setRotate] = useState(true);
  const [snapshot, setSnapshot] = useState(false);
  const [detailsPage, setDetailsPage] = useState(0);
  useEffect(() => {
    if (!rotate) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    function updateTimer() {
      if (timer !== undefined) clearInterval(timer);
      timer = document.hidden ? undefined : setInterval(() => {
        setCamera(previous => (previous + 1) % GARCEAU_CAMERAS.length);
      }, CAMERA_DWELL_MS);
    }
    updateTimer();
    document.addEventListener("visibilitychange", updateTimer);
    return () => {
      if (timer !== undefined) clearInterval(timer);
      document.removeEventListener("visibilitychange", updateTimer);
    };
  }, [rotate]);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  useEffect(() => { buttons.current[0]?.focus(); }, []);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let active: AbortController | undefined;
    async function sync() {
      if (!document.hidden) {
        active = new AbortController();
        try {
          const response = await fetch("/api/ski/garceau", {signal:active.signal});
          if (!response.ok) throw new Error("Rapport indisponible");
          const next = await response.json();
          if (!stopped) setData(next);
        } catch {
          if (!stopped) setData(prev => ({report:prev?.report ?? null, stale:true}));
        }
      }
      if (!stopped) timer = setTimeout(sync, 60_000);
    }
    void sync();
    return () => { stopped = true; clearTimeout(timer); active?.abort(); };
  }, []);
  const report = data?.report;
  const current = GARCEAU_CAMERAS[camera];
  const metrics = report?.metrics ?? [];
  const find = (pattern: RegExp) => metrics.find(item => pattern.test(item.label));
  const temperature = metrics.find(item => /°\s*C/i.test(item.value));
  const cards: {label: string; datum?: GarceauMetric; detail?: string; icon: string}[] = [
    {label:"Pistes ouvertes", datum:find(/pistes/i), icon:"M3 17 9 7l3 5 3-4 6 9H3Z"},
    {label:"Remontées", datum:find(/remontées/i), icon:"M4 6h16M12 6v4m-5 3a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v4H7Z"},
    {label:"Température", datum:temperature, detail:temperature?.label, icon:"M11 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0Z"},
    {label:"Neige · 24 h", datum:find(/24\s*h/i), icon:"M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7"},
  ];
  const additional = metrics.filter(item => !cards.some(card => card.datum === item));
  const detailRows = report ? [...additional, ...report.details].sort((a,b) => detailPriority(a.label)-detailPriority(b.label)) : [];
  const pageCount = Math.max(1, Math.ceil(detailRows.length / DETAILS_PAGE_SIZE));
  const page = Math.min(detailsPage, pageCount - 1);
  const rows = (items: GarceauMetric[]) => items.map(item => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>);
  return <main className={styles.screen} aria-busy={!data}>
    <header className={styles.masthead}>
      <div className={styles.mastheadInner}>
        {/* Logo officiel : Ski Garceau. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <h1><img className={styles.logo} src="/ski-garceau.png" width={396} height={60} alt="Ski Garceau" /></h1>
        <strong className={styles.issue} aria-label="Date du bulletin" aria-live="polite">
          {report?.date ?? (data ? "Bulletin indisponible" : "Chargement…")}
          {data?.stale && report && <small>En cache</small>}
        </strong>
      </div>
    </header>
    <div className={styles.content}>
      <dl className={styles.metrics} aria-label="Conditions essentielles">
        {cards.map(card => <div className={styles.metric} key={card.label}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={card.icon}/></svg>
          <dt>{card.label}</dt><dd>{card.datum?.value ?? "—"}</dd>
          {card.detail && <dd className={styles.condition}>{card.detail}</dd>}
        </div>)}
      </dl>
      <div className={styles.split}>
        <section className={styles.panel} aria-label="Webcams de la montagne">
          <div className={styles.panelHeader}>
            <h2>Webcams</h2>
            <div className={styles.tabs} aria-label="Sélection de la webcam">
              {GARCEAU_CAMERAS.map((cam,index) => <button key={cam.name} type="button"
                ref={element => { buttons.current[index] = element; }} aria-pressed={index === camera}
                onKeyDown={event => {
                  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                  event.preventDefault();
                  const delta = event.key === "ArrowRight" ? 1 : -1;
                  buttons.current[(index + delta + GARCEAU_CAMERAS.length) % GARCEAU_CAMERAS.length]?.focus();
                }} onClick={() => { setCamera(index); setRotate(false); }}>{cam.name}</button>)}
            </div>
          </div>
          <div className={styles.video}>
            {snapshot ? <WebcamSnapshot key={current.alias} camera={current}/> : <iframe key={current.url} src={current.url} title={`Webcam Ski Garceau · ${current.name}`}
              sandbox="allow-scripts allow-same-origin" allow="autoplay; fullscreen" referrerPolicy="no-referrer" />}
          </div>
          <div className={styles.panelFoot}>
            <button type="button" className={styles.secondary} aria-pressed={snapshot} onClick={() => setSnapshot(v => !v)}>
              {snapshot ? "Reprendre le direct" : "Image de secours"}
            </button>
            <button type="button" className={styles.secondary} aria-pressed={rotate}
              aria-label="Rotation automatique des webcams" onClick={() => setRotate(previous => !previous)}>
              {rotate ? "Rotation auto : oui" : "Rotation auto : pause"}
            </button>
            <a href={GARCEAU_WEBCAMS} target="_blank" rel="noreferrer">Site officiel ↗</a>
            {showFullscreen && <ScreenToggle />}
          </div>
        </section>
        <section className={`${styles.panel} ${styles.conditions}`} aria-label="Conditions de ski">
          <div className={styles.panelHeader}><h2>Conditions de ski</h2></div>
          {report ? <>
            <dl className={styles.details + " " + styles.allDetails}>{rows(detailRows)}</dl>
            <dl className={styles.details + " " + styles.tvDetails}>{rows(detailRows.slice(page * DETAILS_PAGE_SIZE, (page + 1) * DETAILS_PAGE_SIZE))}</dl>
          </> : <p className={styles.empty}>{data ? "Le rapport de la station est temporairement indisponible. Les webcams restent accessibles." : "Récupération du bulletin de la station…"}</p>}
          <div className={styles.panelFoot}>
            <a href={GARCEAU_CONDITIONS} target="_blank" rel="noreferrer">Rapport et carte ↗</a>
            {pageCount > 1 && <button type="button" className={styles.secondary + " " + styles.more}
              onClick={() => setDetailsPage((page + 1) % pageCount)}>Détails {page + 1}/{pageCount} →</button>}
          </div>
        </section>
      </div>
    </div>
  </main>;
}
