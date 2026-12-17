"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { HlsPlayer, type PlaybackState } from "@/components/newsroom/HlsPlayer";
import { EditorialTimeline } from "@/components/newsroom/EditorialTimeline";
import { LiveGridMark, LiveGridWordmark } from "@/components/brand/LiveGridBrand";
import { CatalogPicker, type CatalogChoice } from "@/components/remote/CatalogPicker";
import { RemoteControl } from "@/components/remote/RemoteControl";
import type { MobileSnapshot } from "@/lib/mobile-snapshot";
import type { NewsStory } from "@/lib/news/aggregator";
import { captionsEnabled, type CaptionMode } from "@/lib/video/captions";
import type { PublicChannel } from "@/lib/video/player";
import styles from "./mobile.module.css";

type View = "live" | "news" | "screens";
const VIEWS = [
  ["live", "Direct", "M3 5h18v14H3z M10 9l5 3-5 3z"],
  ["news", "Actualités", "M5 4h14v16H5z M8 8h8 M8 12h8 M8 16h5"],
  ["screens", "Écrans", "M3 4h18v13H3z M8 21h8 M12 17v4"],
] as const;
const RECENT_KEY = "livegrid-mobile-channel";
const CAPTIONS_KEY = "livegrid-mobile-captions";
const COUNTS = [1, 2, 3, 4] as const;
type Count = (typeof COUNTS)[number];

function httpLink(raw: string | null) {
  try {
    const parsed = new URL(raw ?? "");
    return ["https:", "http:"].includes(parsed.protocol) && !parsed.username && !parsed.password ? parsed.href : null;
  } catch { return null; }
}

function PersonalPlayer({ channel, running, muted, captions, slot }: {
  channel: PublicChannel | null; running: boolean; muted: boolean; captions: boolean; slot: number;
}) {
  const [status, setStatus] = useState<{ state: PlaybackState; detail: string }>({ state: "loading", detail: "" });
  const [retry, setRetry] = useState(0);
  const onState = useCallback((state: PlaybackState, detail = "") => setStatus({ state, detail }), []);
  const active = Boolean(channel && running);
  const description = !channel ? "Choisis une chaîne" : !active ? "Lecture arrêtée" : status.state === "error" ? "Signal indisponible" : "Connexion…";
  return <div className={styles.player} data-slot={slot} data-playing={active && status.state === "playing"}>
    {active && channel && <HlsPlayer key={retry} channel={channel} personal muted={muted} captions={captions}
      concurrentStreams={4} startDelayMs={slot * 180} onState={onState} />}
    {(!active || status.state !== "playing") && <div className={styles.videoPlaceholder} role="status">
      <strong>{description}</strong>
      {status.detail && active && <span title={status.detail}>{status.detail}</span>}
      {active && status.state === "error" && <button type="button" onClick={() => setRetry(i => i + 1)}>Réessayer</button>}
    </div>}
  </div>;
}

function Article({ article, onClose }: { article: NewsStory; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = box.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const url = httpLink(article.url);
  return <dialog ref={box} className={styles.article} onClose={onClose} aria-labelledby="mobile-article-title">
    <div className={styles.sectionHeading}><span className={styles.kicker}>{article.source}</span>
      <button type="button" autoFocus onClick={onClose}>Fermer</button></div>
    <h2 id="mobile-article-title">{article.title}</h2>
    {article.summary && <p>{article.summary}</p>}
    {url && <a href={url} target="_blank" rel="noopener noreferrer" className={styles.primary}>Lire chez le média ↗</a>}
  </dialog>;
}

export function MobileNewsroom({ csrf, initial, initialView = "live" }: { csrf: string; initial: MobileSnapshot; initialView?: View }) {
  const [data, setData] = useState(initial);
  const [view, setView] = useState<View>(initialView);
  const [category, setCategory] = useState("");
  const [article, setArticle] = useState<NewsStory | null>(null);
  const [slots, setSlots] = useState<(PublicChannel | null)[]>(() => [
    initial.channels.find(c => c.id === initial.initialState.channelId && c.directAvailable)
      ?? initial.channels.find(c => c.directAvailable) ?? null, null, null, null,
  ]);
  const [count, setCount] = useState<Count>(1);
  const [selected, setSelected] = useState(0);
  const [audioSlot, setAudioSlot] = useState<number | null>(null);
  const [captionMode, setCaptionMode] = useState<CaptionMode>("auto");
  const channel = slots[selected];
  const [isPlaying, setPlaying] = useState(true);
  const [visibility, setVisibility] = useState(true);
  const [catalog, setCatalog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [offline, setOffline] = useState(false);
  const [expired, setExpired] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const mosaic = useRef<HTMLDivElement>(null);
  const manualSelection = useRef(false);
  const expire = useCallback(() => setExpired(true), []);
  const visibleChannels = data.channels.filter(c => c.directAvailable);
  const topics = [...new Set(data.stories.map(s => s.category))];
  const selection = category ? data.stories.filter(s => s.category === category) : data.stories;
  const priority = !category || data.priority?.category === category ? data.priority : null;

  useEffect(() => {
    const check = () => {
      setVisibility(!document.hidden);
      if (document.hidden) setAudioSlot(null);
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);

  useEffect(() => {
    const request = new AbortController();
    const refresh = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/mobile", { cache: "no-store", signal: request.signal });
        if (response.status === 401) { if (!request.signal.aborted) expire(); return; }
        if (!response.ok) throw Error();
        const latest: MobileSnapshot = await response.json();
        if (!request.signal.aborted) { setData(latest); setOffline(false); }
      } catch { if (!request.signal.aborted) setOffline(true); }
    };
    const timer = setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); request.abort(); document.removeEventListener("visibilitychange", refresh); };
  }, [expire]);

  useEffect(() => {
    let saved: string | null = null;
    try {
      const captions = localStorage.getItem(CAPTIONS_KEY);
      if (captions === "on" || captions === "off") queueMicrotask(() => setCaptionMode(captions));
      saved = localStorage.getItem(RECENT_KEY);
    } catch {}
    if (!saved) return;
    const request = new AbortController();
    void fetch("/api/mobile", {
      method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf },
      body: JSON.stringify({ id: Number(saved) }), signal: request.signal,
    }).then(async res => {
      if (res.ok) {
        const { channel: restored } = await res.json() as { channel: PublicChannel };
        if (!request.signal.aborted && !manualSelection.current) setSlots(current => [restored, ...current.slice(1)]);
      }
    }).catch(() => {});
    return () => request.abort();
  }, [csrf]);

  function select(next: PublicChannel) {
    manualSelection.current = true;
    setSlots(current => current.map((item, index) => index === selected ? next : item));
    if (audioSlot === selected) setAudioSlot(null);
    setPlaying(true);
    setCatalog(false);
    if (selected === 0) { try { localStorage.setItem(RECENT_KEY, String(next.id)); } catch {} }
  }
  async function selectCatalog(choice: CatalogChoice) {
    setBusy(true); setCatalogError("");
    try {
      const res = await fetch("/api/mobile", {
        method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({ id: choice.id }),
      });
      const response = await res.json();
      if (res.status === 401) expire();
      if (!res.ok || !response.channel) throw Error(response.error || "La chaîne n’a pas pu être chargée.");
      select(response.channel);
      content.current?.scrollTo(0, 0);
    } catch (e) { setCatalogError(e instanceof Error ? e.message : "La chaîne n’a pas pu être chargée."); }
    finally { setBusy(false); }
  }
  function show(next: View) {
    setView(next);
    setArticle(null);
    if (next !== "live") setAudioSlot(null);
    content.current?.scrollTo(0, 0);
  }
  function resize(next: Count) {
    if (next === count) return;
    manualSelection.current = true;
    setCount(next);
    setSelected(i => i < next ? i : 0);
    setAudioSlot(i => i !== null && i < next ? i : null);
    setCatalog(false);
    setSlots(current => {
      const result = [...current];
      for (let i = 0; i < next; i += 1) {
        if (!result[i]) result[i] = visibleChannels.find(c => !result.some(slot => slot?.id === c.id)) ?? null;
      }
      return result;
    });
  }
  function selectedVideo() {
    return mosaic.current?.querySelector<HTMLVideoElement>(`[data-slot="${selected}"] video`);
  }
  function toggleSound() {
    const video = selectedVideo();
    if (!video) return;
    const next = audioSlot === selected ? null : selected;
    // Apply under the tap gesture for Safari. Only one player is ever unmuted.
    for (const item of mosaic.current?.querySelectorAll("video") ?? []) {
      item.muted = item !== video || next === null;
    }
    if (next !== null) void video.play().catch(() => {});
    setAudioSlot(next);
  }
  function fullScreen() {
    const video = selectedVideo() as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!video) return;
    try {
      if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
      else void video.requestFullscreen?.().catch(() => {});
    } catch { /* Native fullscreen may reject before metadata is loaded. */ }
  }
  function moveChannel(direction: number) {
    const at = visibleChannels.findIndex(c => c.id === channel?.id);
    const next = at < 0 ? (direction > 0 ? 0 : visibleChannels.length - 1)
      : (at + direction + visibleChannels.length) % visibleChannels.length;
    if (visibleChannels[next]) select(visibleChannels[next]);
  }
  return <main className={styles.shell}>
    <header className={styles.header}>
      <LiveGridMark className={styles.mark} />
      <h1><LiveGridWordmark /></h1>
      <span className={styles.mode}>{offline ? "Dernières données" : "Direct et écrans"}</span>
    </header>
    <div className={styles.content} ref={content}>
      {expired && <p className={styles.message} role="status">Session expirée. <a href="/admin/login?next=/mobile">Se reconnecter</a></p>}
      {view === "live" && <>
        <section aria-labelledby="mobile-direct-title" className={styles.panel}>
          <div className={styles.sectionHeading}>
            <span className={styles.kicker}><i /> Sur cet appareil</span>
            <div className={styles.count} role="group" aria-label="Nombre de flux">
              {COUNTS.map(n => <button key={n} type="button" aria-pressed={count === n}
                aria-label={n === 1 ? "1 flux" : `${n} flux`} disabled={busy} onClick={() => resize(n)}>{n}</button>)}
            </div>
          </div>
          <h2 id="mobile-direct-title">{count === 1 ? channel?.name || "Direct" : "Mosaïque en direct"}</h2>
          <div className={styles.mosaic} data-count={count} ref={mosaic}>
            {slots.slice(0, count).map((item, i) => <div className={styles.tile} key={i} data-selected={selected === i}>
              {count > 1 && <button type="button" aria-pressed={selected === i} disabled={busy}
                aria-label={`Case ${i + 1} : ${item?.name || "Choisir une chaîne"}`}
                onClick={() => { setSelected(i); if (!item) { setCatalogError(""); setCatalog(true); } }}>
                <b>{i + 1}</b><span>{item?.name || "Choisir une chaîne"}</span>
                {audioSlot === i && <small aria-label="Son actif">♪</small>}
              </button>}
              <PersonalPlayer key={item?.id ?? "empty"} channel={item} running={isPlaying && visibility && !expired}
                slot={i} muted={audioSlot !== i} captions={captionsEnabled(captionMode, audioSlot !== i)} />
            </div>)}
          </div>
          <div className={styles.playTools} aria-label="Commandes de lecture">
            <button type="button" disabled={!slots.slice(0, count).some(Boolean)} onClick={() => {
              if (isPlaying) setAudioSlot(null);
              setPlaying(p => !p);
            }}>{isPlaying ? "Arrêter" : "Lire"}</button>
            <button type="button" disabled={!isPlaying || !channel || expired}
              aria-pressed={audioSlot === selected} onClick={toggleSound}>
              {audioSlot === selected ? "Couper le son" : "Activer le son"}</button>
            <button type="button" disabled={!isPlaying || !channel || expired} onClick={fullScreen}>Plein écran</button>
          </div>
          <div className={styles.options}>
            <label>Sous-titres<select value={captionMode} onChange={e => {
              const next = e.target.value as CaptionMode;
              setCaptionMode(next);
              try { localStorage.setItem(CAPTIONS_KEY, next); } catch {}
            }}>
              <option value="auto">Auto sans son</option><option value="on">Activés</option><option value="off">Désactivés</option>
            </select></label>
            <button className={styles.lightButton} type="button" disabled={busy}
              onClick={() => { setCatalogError(""); setCatalog(!catalog); }} aria-expanded={catalog}>Catalogue</button>
          </div>
          {visibleChannels.length > 0 && <div className={styles.zap}>
            <button type="button" disabled={busy} onClick={() => moveChannel(-1)} aria-label="Chaîne précédente">‹</button>
            <label>
              <span className={styles.sr}>Chaîne configurée</span>
              <select disabled={busy} value={visibleChannels.some(c => c.id === channel?.id) ? channel?.id : ""} onChange={e => {
                const next = visibleChannels.find(c => c.id === Number(e.target.value));
                if (next) select(next);
              }}>
                <option value="" disabled>Chaînes configurées</option>
                {visibleChannels.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <button type="button" disabled={busy} onClick={() => moveChannel(1)} aria-label="Chaîne suivante">›</button>
          </div>}
          {catalog && <div className={styles.catalog}>
            <CatalogPicker slot={selected} disabled={busy || expired} error={catalogError} onClose={() => setCatalog(false)}
              onSelect={choice => void selectCatalog(choice)} />
            {busy && <p role="status">Vérification du flux…</p>}
          </div>}
        </section>
        {priority && <aside className={styles.feature}>
          <span className={styles.kicker}>À la une</span>
          <button type="button" onClick={() => { show("news"); setArticle(priority); }}>{priority.title}</button>
          <span>{priority.source}</span>
        </aside>}
      </>}
      {view === "news" && <section className={styles.news} aria-labelledby="mobile-news-title">
        <h2 id="mobile-news-title">Actualités</h2>
        <div className={styles.filters} aria-label="Filtrer les actualités">
          {["", ...topics].map(t => <button key={t} type="button" aria-pressed={category === t} onClick={() => setCategory(t)}>{t || "Tout"}</button>)}
        </div>
        <EditorialTimeline stories={selection} priority={priority} timezone={data.timezone} now={data.now}
          onOpen={setArticle} empty="Aucune nouvelle dans cette catégorie." />
        {article && <Article article={article} onClose={() => setArticle(null)} />}
      </section>}
      {view === "screens" && <section aria-labelledby="mobile-screens-title">
        <div className={styles.sectionIntro}><h2 id="mobile-screens-title">Écrans de la maison</h2>
          <p>Les commandes de cet onglet agissent sur le Board et la télé. Ton direct iPhone reste indépendant.</p></div>
        {!expired && <RemoteControl inline csrf={csrf} initialState={data.initialState} channels={data.channels}
          initialHealth={data.initialHealth} stories={data.stories.slice(0, 20)} onUnauthorized={expire} footer={<><Link href="/">Voir le tableau</Link><Link href="/admin">Administration</Link></>} />}
      </section>}
    </div>
    <nav className={styles.nav} aria-label="Navigation LiveGrid">
      {VIEWS.map(([id, title, path]) => <button type="button" key={id} aria-current={view === id ? "page" : undefined} onClick={() => show(id)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>{title}
      </button>)}
    </nav>
  </main>;
}
