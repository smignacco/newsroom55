"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { HlsPlayer, type PlaybackState } from "@/components/newsroom/HlsPlayer";
import type { ChaletState } from "@/lib/control/chalet";
import type { PublicChannel } from "@/lib/video/player";
import { ChaletNewsDesk } from "./public-panels";
import styles from "./tv.module.css";

function Feed({ channel, muted, count, volume, index }: {channel: PublicChannel; muted: boolean; count: number; volume: number; index: number}) {
  const [startDelayMs] = useState(() => index * 750);
  const [state, setState] = useState<PlaybackState>("loading");
  const [detail, setDetail] = useState("");
  const onState = useCallback((next: PlaybackState, message = "") => {
    setState(next);
    setDetail(message);
  }, []);
  return <>
    <HlsPlayer channel={channel} muted={muted} volume={volume} concurrentStreams={count} startDelayMs={startDelayMs} onState={onState} />
    {state !== "playing" && <span className={styles.status} role="status">
      {state === "error" ? (detail || "Signal indisponible") : "Connexion…"}
    </span>}
  </>;
}

export function ChaletPlayer({ initial }: {initial: ChaletState}) {
  const [view, setView] = useState(initial);
  const [enabled, allowAudio] = useState(false);
  const [connected, setConnected] = useState(true);
  const grid = useRef<HTMLDivElement>(null);
  const audioButton = useRef<HTMLButtonElement>(null);
  useEffect(() => { audioButton.current?.focus(); }, []);
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    let request: AbortController;
    async function refresh() {
      request = new AbortController();
      try {
        const response = await fetch("/api/chalet/state", {cache: "no-store", signal: request.signal});
        if (!response.ok) throw new Error("State unavailable");
        const latest: ChaletState = await response.json();
        if (!stopped) { setView(latest); setConnected(true); }
      } catch {
        if (!stopped) setConnected(false);
      } finally {
        if (!stopped) timer = setTimeout(refresh, 2000);
      }
    }
    void refresh();
    return () => { stopped = true; clearTimeout(timer); request?.abort(); };
  }, []);
  function toggleAudio() {
    if (!enabled && !view.muted) {
      const selected = [...(grid.current?.querySelectorAll("video") ?? [])][view.channels.findIndex(c => c.id === view.audioChannelId)];
      if (selected) {
        selected.muted = false;
        selected.volume = view.volume / 100;
        void selected.play().catch(() => {});
      }
    }
    allowAudio(!enabled);
  }
  const focus = view.layoutMode === "focus" && view.channels.length > 1;
  return <ChaletNewsDesk connected={connected} audioControl={
    <button ref={audioButton} type="button" onClick={toggleAudio} aria-pressed={enabled}>
      {enabled ? "Couper le son sur cette télé" : "Autoriser le son sur cette télé"}
    </button>}>
    {view.channels.length ? <div ref={grid} className={styles.grid} data-count={view.channels.length} data-focus={focus}>
      {view.channels.map((channel, index) => <section className={styles.tile} key={channel.id} data-active={focus && channel.id === view.focusChannelId}>
        <Feed channel={channel} muted={!enabled || view.muted || view.audioChannelId !== channel.id}
          volume={view.volume / 100} count={view.channels.length} index={index} />
        <footer>{channel.name}{enabled && !view.muted && view.audioChannelId === channel.id && <span>SON ACTIF</span>}</footer>
      </section>)}
    </div> : <p>Aucune chaîne en direct configurée.</p>}
  </ChaletNewsDesk>;
}
