"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { HlsPlayer, type PlaybackState } from "@/components/newsroom/HlsPlayer";
import { EditorialTimeline } from "@/components/newsroom/EditorialTimeline";
import { LiveGridMark, LiveGridWordmark } from "@/components/brand/LiveGridBrand";
import { BriefingPreview } from "./BriefingPreview";
import { ChannelLibrary } from "./ChannelLibrary";
import { useMosaicGestures } from "./useMosaicGestures";
import { encodeFavorites, FAVORITES_KEY, restoreFavorites } from "@/lib/video/mobile-favorites";
import { RemoteControl } from "@/components/remote/RemoteControl";
import type { MobileSnapshot } from "@/lib/mobile-snapshot";
import type { NewsStory } from "@/lib/news/aggregator";
import { captionsEnabled, type CaptionMode } from "@/lib/video/captions";
import type { PublicChannel } from "@/lib/video/player";
import { formatNewsTime } from "@/lib/time";
import styles from "./mobile.module.css";

type View = "live" | "channels" | "news" | "screens";
const VIEWS = [
  ["live", "Direct", "M3 5h18v14H3z M10 9l5 3-5 3z"],
  ["channels", "Chaînes", "M4 5h16 M4 12h16 M4 19h16 M8 3v4 M15 10v4 M10 17v4"],
  ["news", "Actualités", "M5 4h14v16H5z M8 8h8 M8 12h8 M8 16h5"],
  ["screens", "Écrans", "M3 4h18v13H3z M8 21h8 M12 17v4"],
] as const;
const RECENT_KEY = "livegrid-mobile-channel";
const CAPTIONS_KEY = "livegrid-mobile-captions";
const COUNTS = [1, 2, 3, 4] as const;
type Count = (typeof COUNTS)[number];

const ICONS = {
  expand: "M9 4H4v5m11-5h5v5m0 6v5h-5m-6 0H4v-5",
  close: "M6 6l12 12M18 6 6 18",
  sound: "M4 9h4l5-4v14l-5-4H4z m12-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14",
  mute: "M4 9h4l5-4v14l-5-4H4z m12 1l5 5m0-5l-5 5",
  previous: "m14 5-7 7 7 7",
  next: "m10 5 7 7-7 7",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0zm-2 5 6 6",
  settings: "M4 7h16M4 12h16M4 17h16 M8 5v4m8 1v4m-6 1v4",
} as const;
function Icon({ name }: { name: keyof typeof ICONS }) {
  return <svg className={styles.icon} viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>;
}

function Sheet({ label, onClose, children }: { label: string; onClose: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} className={styles.sheet} aria-label={label} onCancel={e => { e.preventDefault(); onClose(); }}>
    <div className={styles.sheetHeader}><h2>{label}</h2>
      <button type="button" aria-label="Fermer le panneau" onClick={onClose}><Icon name="close" /></button></div>
    <div className={styles.sheetContent}>{children}</div>
  </dialog>;
}

function httpLink(raw: string | null) {
  try {
    const parsed = new URL(raw ?? "");
    return ["https:", "http:"].includes(parsed.protocol) && !parsed.username && !parsed.password ? parsed.href : null;
  } catch { return null; }
}

function PersonalPlayer({ channel, running, muted, captions, slot, order = slot, onPlaying }: {
  channel: PublicChannel | null; running: boolean; muted: boolean; captions: boolean; slot: number; order?: number; onPlaying?: () => void;
}) {
  const [status, setStatus] = useState<{ state: PlaybackState; detail: string }>({ state: "loading", detail: "" });
  const [retry, setRetry] = useState(0);
  const player = useRef<HTMLDivElement>(null);
  const onState = useCallback((state: PlaybackState, detail = "") => {
    setStatus({ state, detail });
    if (state === "playing") onPlaying?.();
  }, [onPlaying]);
  const active = Boolean(channel && running);
  const gesture = status.state === "blocked";
  const description = gesture ? "Lecture en attente" : !channel ? "Choisis une chaîne" : !active ? "Lecture arrêtée" : status.state === "error" ? "Signal indisponible" : "Connexion…";
  return <div ref={player} className={styles.player} data-slot={slot} data-playing={active && status.state === "playing"}>
    {active && channel && <HlsPlayer key={retry} channel={channel} personal muted={muted} captions={captions}
      concurrentStreams={4} startDelayMs={order * 180} onState={onState} />}
    {(!active || status.state !== "playing") && <div className={styles.videoPlaceholder} role="status">
      <strong>{description}</strong>
      {status.detail && active && <span title={status.detail}>{status.detail}</span>}
      {active && gesture && <button type="button" onClick={() => {
        void player.current?.querySelector("video")?.play().catch(() => {});
      }}>{muted ? "Lancer la lecture" : "Lancer avec le son"}</button>}
      {active && status.state === "error" && <button type="button" onClick={() => setRetry(i => i + 1)}>Réessayer</button>}
    </div>}
  </div>;
}

type PreviewChoice = { id: number; name: string };
type CaptionCheck = { status: "compatible" | "embedded" | "not-declared" | "not-live" | "unverified"; language?: string | null; anchored?: boolean };
const CAPTION_CHECK_LABELS: Record<CaptionCheck["status"], string> = {
  compatible: "Sous-titres séparés lisibles",
  embedded: "Sous-titres intégrés à la vidéo",
  "not-declared": "Aucune piste texte séparée annoncée",
  "not-live": "Sous-titres à la demande, pas en direct",
  unverified: "Compatibilité non confirmée",
};
function ChannelPreview({ item, csrf, onClose, onAdd, onExpire, captionCheck, onCaptionCheck }: {
  item: PreviewChoice; csrf: string; onClose: () => void;
  onAdd?: (channel: PublicChannel) => void; onExpire: () => void;
  captionCheck: CaptionCheck | null; onCaptionCheck: (id: number, value: CaptionCheck) => void;
}) {
  const [state, setState] = useState<{ channel?: PublicChannel; error?: string }>({});
  const [videoRequested, setVideoRequested] = useState(false);
  const [checking, setChecking] = useState(false);
  const captionsRequest = useRef<AbortController | null>(null);
  const [running, setRunning] = useState(true);
  const [audio, setAudio] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!videoRequested) return;
    const controller = new AbortController();
    void verifyMobileChannel(item.id, csrf, controller.signal, onExpire).then(channel => {
      if (!controller.signal.aborted) setState({ channel });
    }).catch(e => {
      if (!controller.signal.aborted) setState({ error: e instanceof Error ? e.message : "Aperçu indisponible." });
    });
    return () => controller.abort();
  }, [item.id, csrf, onExpire, videoRequested]);

  useEffect(() => () => captionsRequest.current?.abort(), []);

  async function checkCaptions() {
    if (captionsRequest.current) return;
    const controller = new AbortController();
    captionsRequest.current = controller;
    setChecking(true);
    try {
      const response = await fetch("/api/mobile", {
        method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({ id: item.id, intent: "inspect-captions" }), signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (response.status === 401) onExpire();
      if (!response.ok) throw Error();
      const result = await response.json() as CaptionCheck;
      if (controller.signal.aborted) return;
      onCaptionCheck(item.id, Object.hasOwn(CAPTION_CHECK_LABELS, result.status) ? result : { status: "unverified" });
    } catch { if (!controller.signal.aborted) onCaptionCheck(item.id, { status: "unverified" }); }
    finally { captionsRequest.current = null; if (!controller.signal.aborted) setChecking(false); }
  }

  useEffect(() => {
    if (!state.channel || !running) return;
    const timer = window.setTimeout(() => { setAudio(false); setRunning(false); }, 60_000);
    const stop = () => { if (document.hidden) { setAudio(false); setRunning(false); } };
    document.addEventListener("visibilitychange", stop);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange",stop); };
  }, [state.channel, running]);

  function toggleAudio() {
    const video = ref.current?.querySelector("video");
    if (video) {
      video.muted = audio;
      if (!audio && video.paused && video.readyState > 0) void video.play().catch(() => {});
    }
    setAudio(!audio);
  }

  return <Sheet label={`Aperçu · ${item.name}`} onClose={onClose}>
    {!videoRequested ? <button className={styles.secondary} type="button" onClick={() => setVideoRequested(true)}>Lancer l’aperçu vidéo</button>
      : state.error ? <p role="alert">{state.error}</p> : !state.channel ? <p role="status">Vérification du flux…</p> : <>
      <div className={styles.previewFrame} ref={ref}>
        <PersonalPlayer channel={state.channel} running={running} muted={!audio} captions={false} slot={0} />
      </div>
      <div className={styles.previewActions}>
        {running ? <button className={styles.secondary} type="button" onClick={toggleAudio}
          aria-pressed={audio}>{audio ? "Couper le son de l’aperçu" : "Activer le son de l’aperçu"}</button>
          : <button className={styles.secondary} type="button" onClick={() => setRunning(true)}>Relancer l’aperçu</button>}
        {onAdd && <button className={styles.primary} type="button" onClick={() => onAdd(state.channel!)}>Ajouter à Direct</button>}
      </div>
      <p className={styles.note}>L’aperçu ne change pas ta sélection ni tes écrans.</p>
    </>}
    <section className={styles.captionCheck} aria-label="Compatibilité avec le résumé IA">
      <button className={styles.secondary} type="button" disabled={checking} onClick={() => void checkCaptions()}>
        {checking ? "Vérification des sous-titres…" : "Vérifier pour le résumé IA"}
      </button>
      {captionCheck && !checking && <div role="status">
        <strong>{CAPTION_CHECK_LABELS[captionCheck.status]}</strong>
        {captionCheck.status === "compatible" && <p className={styles.note}>
          {captionCheck.language ? `Langue : ${captionCheck.language}. ` : ""}
          {captionCheck.anchored ? "Échantillon horodaté." : "Horodatage à confirmer."} Couverture de 24 h non vérifiée.
        </p>}
        {captionCheck.status === "embedded" && <p className={styles.note}>Non admissible au pilote sans vidéo.</p>}
      </div>}
    </section>
  </Sheet>;
}

async function verifyMobileChannel(id: number, csrf: string, signal?: AbortSignal, onExpire?: () => void) {
  const res = await fetch("/api/mobile", {
    method: "POST", headers: { "content-type": "application/json", "x-csrf-token": csrf },
    body: JSON.stringify({ id }), signal,
  });
  if (res.status === 401 && !signal?.aborted) onExpire?.();
  const response = await res.json() as { channel?: PublicChannel; error?: string };
  if (!res.ok || !response.channel) throw Error(response.error || "Cette chaîne n’est pas disponible en direct.");
  return response.channel;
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

export function MobileNewsroom({ csrf, initial, initialView = "live", briefingPreview = false }: { csrf: string; initial: MobileSnapshot; initialView?: View; briefingPreview?: boolean }) {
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
  const [slotKeys, setSlotKeys] = useState([0, 1, 2, 3]);
  const [soundOn, setSoundOn] = useState(false);
  const [favorites, setFavorites] = useState<PublicChannel[] | null>(null);
  const [captionMode, setCaptionMode] = useState<CaptionMode>("auto");
  const channel = slots[selected];
  const [isPlaying, setPlaying] = useState(true);
  const [visibility, setVisibility] = useState(true);
  const [catalog, setCatalog] = useState(false);
  const [preview, setPreview] = useState<PreviewChoice | null>(null);
  const [captionChecks, setCaptionChecks] = useState<Record<number,CaptionCheck>>({});
  const recordCaptionCheck = useCallback((id: number, result: CaptionCheck) => {
    setCaptionChecks(current => ({ ...current, [id]: result }));
  }, []);
  const [settings, setSettings] = useState(false);
  const [focused, setFocused] = useState<number | null>(null);
  const backToGrid = useRef<HTMLButtonElement>(null);
  const focusTrigger = useRef<number | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [offline, setOffline] = useState(false);
  const [expired, setExpired] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const mosaic = useRef<HTMLDivElement>(null);
  const gestures = useMosaicGestures(mosaic, view === "live" && focused === null && !expired, count, swapSlots);
  const manualSelection = useRef(false);
  const lastRefresh = useRef(initial.now);
  const expire = useCallback(() => setExpired(true), []);
  const visibleChannels = favorites ?? data.channels.filter(c => c.directAvailable);
  const topics = [...new Set(data.stories.map(s => s.category))];
  const selection = category ? data.stories.filter(s => s.category === category) : data.stories;
  const priority = !category || data.priority?.category === category ? data.priority : null;

  useEffect(() => {
    if (focused === null) {
      const slot = focusTrigger.current;
      if (slot !== null) {
        mosaic.current?.querySelector<HTMLButtonElement>(`[data-expand="${slot}"]`)?.focus({ preventScroll: true });
        focusTrigger.current = null;
      }
      return;
    }
    backToGrid.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.fullscreenElement && !document.querySelector("dialog[open]")) {
        setFocused(null);
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [focused]);

  useEffect(() => {
    const check = () => {
      setVisibility(!document.hidden);
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);

  useEffect(() => {
    // Channel search and the screen remote own their requests. Do not refresh
    // the bundled snapshot from those tabs or queue duplicate refreshes.
    if (view !== "live" && view !== "news") return;
    const request = new AbortController();
    let inFlight = false;
    const refresh = async () => {
      if (document.hidden || inFlight || Date.now() - lastRefresh.current < 55_000) return;
      inFlight = true;
      try {
        const response = await fetch("/api/mobile", { cache: "no-store", signal: request.signal });
        if (response.status === 401) { if (!request.signal.aborted) expire(); return; }
        if (!response.ok) throw Error();
        const latest: MobileSnapshot = await response.json();
        if (!request.signal.aborted) { lastRefresh.current = Date.now(); setData(latest); setOffline(false); }
      } catch { if (!request.signal.aborted) setOffline(true); }
      finally { inFlight = false; }
    };
    void refresh();
    const timer = setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); request.abort(); document.removeEventListener("visibilitychange", refresh); };
  }, [view, expire]);

  useEffect(() => {
    let saved: string | null = null;
    let custom: PublicChannel[] | null = null;
    try {
      const captions = localStorage.getItem(CAPTIONS_KEY);
      if (captions === "on" || captions === "off") queueMicrotask(() => setCaptionMode(captions));
      saved = localStorage.getItem(RECENT_KEY);
      custom = restoreFavorites(localStorage.getItem(FAVORITES_KEY));
    } catch {}
    if (custom !== null) {
      const list = custom;
      const first = list.find(c => c.id === Number(saved)) ?? list[0] ?? null;
      queueMicrotask(() => {
        if (!manualSelection.current) {
          setFavorites(list);
          setSlots(current => [first, ...current.slice(1)]);
        }
      });
      return;
    }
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
    setPlaying(true);
    setCatalog(false);
    if (selected === 0) { try { localStorage.setItem(RECENT_KEY, String(next.id)); } catch {} }
  }
  function saveFavorites(next: PublicChannel[]) {
    manualSelection.current = true;
    setFavorites(next);
    try { localStorage.setItem(FAVORITES_KEY, encodeFavorites(next)); } catch {}
  }
  async function addFavorite(id: number) {
    if (pending !== null || visibleChannels.some(c => c.id === id)) return;
    const configured = data.channels.find(c => c.id === id && c.directAvailable);
    if (configured) {
      setCatalogError("");
      saveFavorites([...visibleChannels, configured]);
      return;
    }
    setPending(id); setCatalogError("");
    try {
      const ready = await verifyMobileChannel(id, csrf, undefined, expire);
      saveFavorites([...visibleChannels, ready]);
    } catch (e) { setCatalogError(e instanceof Error ? e.message : "La chaîne n’a pas pu être ajoutée."); }
    finally { setPending(null); }
  }
  function removeFavorite(id: number) {
    setCatalogError("");
    const remaining = visibleChannels.filter(c => c.id !== id);
    saveFavorites(remaining);
    setSlots(current => {
      const next = current.map(slot => slot?.id === id ? null : slot);
      for (let i = 0; i < count; i++) {
        if (current[i]?.id === id) next[i] = remaining.find(c => !next.some(slot => slot?.id === c.id)) ?? null;
      }
      return next;
    });
    try {
      if (localStorage.getItem(RECENT_KEY) === String(id)) localStorage.removeItem(RECENT_KEY);
    } catch {}
  }
  function show(next: View) {
    gestures.cancel();
    gestures.reveal();
    setPreview(null);
    setView(next);
    setArticle(null);
    if (next !== "live") { setFocused(null); setSettings(false); setCatalog(false); }
    content.current?.scrollTo(0, 0);
  }
  function resize(next: Count) {
    if (next === count) return;
    gestures.cancel();
    gestures.reveal();
    manualSelection.current = true;
    setCount(next);
    setSelected(i => i < next ? i : 0);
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
  function applySound(enabled: boolean, slot: number) {
    // Apply to mounted players within the tap for iOS; mute the old player first.
    const players = mosaic.current?.querySelectorAll("video") ?? [];
    const target = enabled ? mosaic.current?.querySelector<HTMLVideoElement>(`[data-slot="${slot}"] video`) : null;
    for (const player of players) if (player !== target) player.muted = true;
    if (target) {
      target.muted = false;
      if (target.paused && target.readyState > 0) void target.play().catch(() => {});
    }
  }
  function swapSlots(a: number, b: number) {
    if (a === b || a < 0 || b < 0 || a >= count || b >= count) return;
    manualSelection.current = true;
    function swap<T>(items: T[]) {
      const next = [...items];
      [next[a], next[b]] = [next[b], next[a]];
      return next;
    }
    const nextFirst = a === 0 ? slots[b] : b === 0 ? slots[a] : slots[0];
    if (a === 0 || b === 0) {
      try {
        if (nextFirst) localStorage.setItem(RECENT_KEY, String(nextFirst.id));
        else localStorage.removeItem(RECENT_KEY);
      } catch {}
    }
    setSlots(swap);
    setSlotKeys(swap);
    setSelected(i => i === a ? b : i === b ? a : i);
  }
  function listenTo(slot: number) {
    if (!slots[slot] || !isPlaying || expired) return;
    applySound(true, slot);
    setSelected(slot);
    setSoundOn(true);
  }
  function toggleSound() {
    applySound(!soundOn, selected);
    setSoundOn(!soundOn);
  }
  function chooseSlot(slot: number) {
    applySound(soundOn, slot);
    setSelected(slot);
  }
  function immersive(slot: number) {
    gestures.cancel();
    gestures.reveal();
    focusTrigger.current = slot;
    chooseSlot(slot);
    setFocused(slot);
  }
  function leaveImmersive() {
    gestures.reveal();
    setFocused(null);
  }
  function nativeFullScreen() {
    const video = selectedVideo() as (HTMLVideoElement & {
      webkitEnterFullscreen?: () => void; webkitSupportsFullscreen?: boolean;
    }) | null;
    if (!video) return;
    try {
      if (video.webkitEnterFullscreen && video.webkitSupportsFullscreen !== false) video.webkitEnterFullscreen();
      else void video.requestFullscreen?.().catch(() => {});
    } catch { /* The edge-to-edge player stays visible when native fullscreen is unavailable. */ }
  }
  function openCatalog(slot: number) {
    chooseSlot(slot);
    setCatalog(true);
  }
  function moveChannel(direction: number) {
    const at = visibleChannels.findIndex(c => c.id === channel?.id);
    const next = at < 0 ? (direction > 0 ? 0 : visibleChannels.length - 1)
      : (at + direction + visibleChannels.length) % visibleChannels.length;
    if (visibleChannels[next]) select(visibleChannels[next]);
  }
  const immersiveMode = view === "live" && focused !== null;
  const recent = (data.priority ? [data.priority, ...data.stories.filter(story => story.id !== data.priority?.id)] : data.stories).slice(0, 5);
  const multi = view === "live" && count > 1 && !immersiveMode;
  const hasDigest = !immersiveMode && recent.length > 0;
  const digest = hasDigest ? <aside className={styles.digest} aria-label="Actualités récentes">
    <div><h3>À suivre</h3><button type="button" onClick={() => show("news")}>Tout voir <Icon name="next" /></button></div>
    <ol>{recent.map((story, i) => <li key={story.id}>
      <button type="button" onClick={() => { show("news"); setArticle(story); }}>
        <span className={i === 0 && story.priority !== "NORMAL" ? styles.digestPriority : undefined}>
          {i === 0 && story.priority !== "NORMAL" ? "À la une" : formatNewsTime(story.published_at, data.timezone)}
        </span>
        <strong>{story.title}</strong>
      </button>
    </li>)}</ol>
  </aside> : null;
  return <main className={styles.shell} data-view={view} data-immersive={immersiveMode} data-multi={multi} data-offline={offline}>
    {!immersiveMode && <header className={styles.header}>
      <LiveGridMark className={styles.mark} />
      <h1><LiveGridWordmark /></h1>
      {offline && <span className={styles.mode} role="status">Hors ligne</span>}
    </header>}
    <div className={styles.content} ref={content} data-live={view === "live"}>
      {expired && <p className={styles.message} role="status">Session expirée. <a href={view === "screens" ? "/admin/login?next=/remote" : briefingPreview ? "/admin/login?next=%2Fmobile%3Fprototype%3Dbulletin" : "/admin/login?next=/mobile"}>Se reconnecter</a></p>}
      {view === "live" && <section aria-labelledby="mobile-direct-title" className={styles.direct} data-digest={hasDigest && !multi}>
        {!immersiveMode && <div className={styles.directBar}>
          <h2 id="mobile-direct-title"><i />Direct</h2>
          <div className={styles.count} role="group" aria-label="Nombre de flux">
            {COUNTS.map(n => <button key={n} type="button" aria-pressed={count === n}
              aria-label={n === 1 ? "1 flux" : `${n} flux`} onClick={() => resize(n)}>{n}</button>)}
          </div>
        </div>}
        {immersiveMode && <div className={styles.focusBar}>
          <button ref={backToGrid} type="button" onClick={leaveImmersive} aria-label="Quitter le plein écran"><Icon name="close" /></button>
          <h2 id="mobile-direct-title">{channel?.name || "Direct"}</h2>
          <button type="button" aria-label="Plein écran natif" title="Plein écran natif"
            disabled={!channel || !isPlaying || expired} onClick={nativeFullScreen}><Icon name="expand" /></button>
        </div>}
        <div className={styles.stage} data-mobile-stage>
          <div className={styles.mosaic} data-mobile-mosaic data-count={count} data-focus={immersiveMode}
            data-chrome={gestures.chrome || !!gestures.drag} ref={mosaic}>
            {slots.slice(0, count).map((item, i) => <div className={styles.tile} key={slotKeys[i]} data-mobile-tile={i}
              data-drag-source={gestures.drag?.from === i} data-drag-target={gestures.drag?.to === i && gestures.drag.from !== i}
              hidden={immersiveMode && focused !== i} data-selected={selected === i}>
              <div className={styles.touchSurface} data-reorder={!immersiveMode && !!item && count > 1 && !expired}
                onPointerDown={e => { if (item) gestures.begin(e, i); }}
                onPointerMove={gestures.move} onPointerUp={gestures.end}
                onPointerCancel={gestures.cancel} onLostPointerCapture={gestures.cancel}
                onContextMenu={e => { if (item && !immersiveMode && count > 1) e.preventDefault(); }}
                onClick={e => {
                  if ((e.target as Element).closest("button,a") || !gestures.canTap()) return;
                  if (item) listenTo(i);
                  else openCatalog(i);
                }}>
                <PersonalPlayer channel={item}
                  running={isPlaying && visibility && !expired && (!immersiveMode || focused === i)}
                  slot={i} order={slotKeys[i]} onPlaying={gestures.reveal} muted={!soundOn || selected !== i} captions={captionsEnabled(captionMode, !soundOn || selected !== i)} />
              </div>
              {!immersiveMode && <div className={styles.tileBar}>
                <button type="button" aria-pressed={selected === i}
                  aria-label={`Case ${i + 1} : ${item?.name || "Choisir une chaîne"}`}
                  onClick={() => { gestures.reveal(); if (item && isPlaying) listenTo(i); else if (item) chooseSlot(i); else openCatalog(i); }}>
                  {count > 1 && <b>{i + 1}</b>}<span>{item?.name || "Choisir une chaîne"}</span>
                  {soundOn && selected === i && <small aria-label="Son actif">♪</small>}
                </button>
                <button type="button" aria-label={`Plein écran : ${item?.name || `flux ${i + 1}`}`}
                  data-expand={i} disabled={!item || expired} onClick={() => immersive(i)}><Icon name="expand" /></button>
              </div>}
            </div>)}
          </div>
          {multi && digest}
        </div>
        {!multi && digest}
        <div className={styles.dock} aria-label="Commandes du flux sélectionné" onClickCapture={gestures.reveal}>
          <button type="button" disabled={!visibleChannels.length || expired} onClick={() => moveChannel(-1)} aria-label="Chaîne précédente"><Icon name="previous" /></button>
          <button type="button" className={styles.channelButton} disabled={expired}
            onClick={() => openCatalog(selected)} aria-label="Catalogue" aria-expanded={catalog}>
            <Icon name="search" /><span>{count > 1 && !immersiveMode ? `Chaîne ${selected + 1}` : "Chaînes"}</span>
          </button>
          <button type="button" disabled={!visibleChannels.length || expired} onClick={() => moveChannel(1)} aria-label="Chaîne suivante"><Icon name="next" /></button>
          <button type="button" disabled={!isPlaying || !channel || expired} aria-pressed={soundOn}
            aria-label={soundOn ? "Couper le son" : "Activer le son"} onClick={toggleSound}>
            <Icon name={soundOn ? "sound" : "mute"} />
          </button>
          <button type="button" aria-label="Réglages de lecture" aria-expanded={settings} onClick={() => setSettings(true)}><Icon name="settings" /></button>
        </div>
        {catalog && <Sheet label={count === 1 ? "Choisir une chaîne" : `Choisir une chaîne · case ${selected + 1}`} onClose={() => setCatalog(false)}>
          {visibleChannels.length ? <ul className={styles.channelList}>
            {visibleChannels.map(c => <li key={c.id}>
              <button type="button" className={styles.directChoice} aria-pressed={c.id === channel?.id}
                disabled={expired} onClick={() => select(c)}>{c.name}</button>
            </li>)}
          </ul> : <p>Ta sélection est vide.</p>}
          <button type="button" className={styles.secondary} onClick={() => show("channels")}>Gérer mes chaînes</button>
        </Sheet>}
        {settings && <Sheet label="Réglages de lecture" onClose={() => setSettings(false)}>
          <label className={styles.field}>Sous-titres<select value={captionMode} onChange={e => {
            const next = e.target.value as CaptionMode;
            setCaptionMode(next);
            try { localStorage.setItem(CAPTIONS_KEY, next); } catch {}
          }}>
            <option value="auto">Auto sans son</option><option value="on">Activés</option><option value="off">Désactivés</option>
          </select></label>
          <p className={styles.note}>Les sous-titres dépendent du diffuseur.</p>
          {count > 1 && !immersiveMode && <>
            <p className={styles.note}>Touche l’image pour écouter. Maintiens le doigt, puis glisse vers une autre case pour l’intervertir.</p>
            <label className={styles.field}>Échanger la case {selected + 1} avec
              <select value="" onChange={e => {
                if (e.target.value !== "") { swapSlots(selected, Number(e.target.value)); setSettings(false); }
              }}>
                <option value="">Choisir une case</option>
                {slots.slice(0, count).map((item, i) => i !== selected &&
                  <option key={i} value={i}>Case {i + 1} · {item?.name ?? "Vide"}</option>)}
              </select>
            </label>
          </>}
          <button className={styles.secondary} type="button" disabled={!slots.slice(0, count).some(Boolean)} onClick={() => {
            setPlaying(p => !p);
            setSettings(false);
          }}>{isPlaying ? "Arrêter la lecture" : "Reprendre la lecture"}</button>
        </Sheet>}
      </section>}
      {view === "channels" && !expired && <ChannelLibrary saved={visibleChannels} pending={pending} error={catalogError}
        captionLabels={Object.fromEntries(Object.entries(captionChecks).map(([id, result]) => [id, CAPTION_CHECK_LABELS[result.status]]))}
        onAdd={id => void addFavorite(id)} onRemove={removeFavorite}
        onPreview={(id,name) => setPreview({ id,name })} onExpire={expire} />}
      {view === "channels" && !expired && preview && <ChannelPreview item={preview} csrf={csrf}
        onClose={() => setPreview(null)} onExpire={expire}
        captionCheck={captionChecks[preview.id] ?? null} onCaptionCheck={recordCaptionCheck}
        onAdd={visibleChannels.some(c => c.id === preview.id) ? undefined : ready => {
          saveFavorites([...visibleChannels, ready]);
          setPreview(null);
        }} />}
      {view === "news" && <section className={styles.news} aria-labelledby="mobile-news-title">
        <div className={styles.newsHeader}><h2 id="mobile-news-title">Actualités</h2>
          <label className={styles.newsFilter}><span className={styles.sr}>Filtrer les actualités</span>
            <select value={category} onChange={e => setCategory(e.target.value)}>
              {["", ...topics].map(t => <option key={t} value={t}>{t || "Rubriques"}</option>)}
            </select>
          </label>
        </div>
        <EditorialTimeline stories={selection} priority={priority} timezone={data.timezone} now={data.now}
          beforeChronology={briefingPreview && !expired ? <BriefingPreview now={initial.now} timezone={data.timezone} /> : undefined}
          onOpen={setArticle} empty="Aucune nouvelle dans cette catégorie." showSources />
        {article && <Article article={article} onClose={() => setArticle(null)} />}
      </section>}
      {view === "screens" && <section aria-labelledby="mobile-screens-title" className={styles.screens}>
        <div className={styles.sectionIntro}><h2 id="mobile-screens-title">Écrans</h2><p>Board et télé du chalet</p></div>
        <div className={styles.screenLinks} role="navigation" aria-label="Accès rapide aux commandes des écrans">
          <a href="#remote-views">Affichage</a><a href="#remote-live">Son</a><a href="#remote-sources">Sources</a>
          <a href="#remote-news">Nouvelles</a><a href="#remote-settings">Réglages</a>
        </div>
        {!expired && <RemoteControl inline csrf={csrf} initialState={data.initialState} channels={data.channels}
          initialHealth={data.initialHealth} stories={data.stories.slice(0, 20)} onUnauthorized={expire} footer={<><Link href="/">Voir le tableau</Link><Link href="/admin">Administration</Link></>} />}
      </section>}
    </div>
    {!immersiveMode && <nav className={styles.nav} aria-label="Navigation LiveGrid">
      {VIEWS.map(([id, title, path]) => <button type="button" key={id} aria-current={view === id ? "page" : undefined} onClick={() => show(id)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={path} /></svg>{title}
      </button>)}
    </nav>}
  </main>;
}
