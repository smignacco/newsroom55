"use client";

import { useEffect, useRef } from "react";
import Hls, { FetchLoader } from "hls.js";
import { selectTextTrack } from "@/lib/video/captions";
import type { PublicChannel } from "@/lib/video/player";
import { hlsBufferProfile } from "@/lib/video/buffer-profile";
import { HLS_HEALTH_CHECK_MS, hlsReconnectDelay, trackHlsProgress } from "@/lib/video/reconnect";

export type PlaybackState = "idle" | "loading" | "playing" | "error" | "blocked";

export function HlsPlayer({
  channel,
  muted,
  volume = 1,
  concurrentStreams,
  onState,
  startDelayMs = 0,
  personal = false,
  captions = false,
}: {
  channel: PublicChannel;
  muted: boolean;
  volume?: number;
  concurrentStreams: number;
  startDelayMs?: number;
  personal?: boolean;
  captions?: boolean;
  onState: (state: PlaybackState, message?: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const resumeRef = useRef<(() => void) | null>(null);

  const captionsRef = useRef(captions);
  const syncCaptionsRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    captionsRef.current = captions;
    syncCaptionsRef.current?.();
  }, [captions]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = muted;
    video.volume = Math.min(1, Math.max(0, volume));
    resumeRef.current?.();
  }, [muted, volume]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let stopped = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let current: { cleanup: () => void } | undefined;
    const profile = hlsBufferProfile(concurrentStreams);
    const nativeHls = Boolean(video.canPlayType("application/vnd.apple.mpegurl"));
    if (!nativeHls && !Hls.isSupported()) {
      onState("error", "Ce navigateur ne prend pas en charge la lecture HLS.");
      return;
    }

    function start() {
      if (stopped || !video) return;
      const controller = new AbortController();
      const progress = trackHlsProgress(video.currentTime, performance.now());
      let hls: Hls | undefined;
      let attached = false;
      let active = true;
      let blocked = false;
      let playPending = false;
      let showingPlayback = false;

      function syncCaptions() {
        if (!personal || !video || !active) return;
        const show = captionsRef.current;
        if (hls && hls.subtitleTracks.length) {
          hls.subtitleDisplay = show;
          if (show && hls.subtitleTrack === -1) {
            const preferred = hls.subtitleTracks.findIndex(t => t.default);
            hls.subtitleTrack = Math.max(0, preferred);
          } else if (!show && hls.subtitleTrack !== -1) {
            hls.subtitleTrack = -1;
          }
          return;
        }
        selectTextTrack(Array.from(video.textTracks), show);
      }
      if (personal) {
        syncCaptionsRef.current = syncCaptions;
        video.textTracks.addEventListener("addtrack", syncCaptions);
        video.addEventListener("loadedmetadata", syncCaptions);
      }

      function retry() {
        if (!active || stopped) return;
        cleanup();
        failures += 1;
        onState("loading", "Signal interrompu. Reconnexion automatique…");
        reconnectTimer = setTimeout(() => {
          reconnectTimer = undefined;
          start();
        }, hlsReconnectDelay(failures, channel.id));
      }

      const play = async () => {
        if (!video || !active || !attached || playPending || !video.paused) return;
        playPending = true;
        try {
          await video.play();
        } catch (error) {
          if (!active) return;
          if (error instanceof Error && error.name === "NotAllowedError") {
            blocked = true;
            onState(personal ? "blocked" : "error", personal
              ? "Le navigateur demande un appui pour lancer la lecture."
              : "Lecture automatique bloquée. Touchez l’écran pour autoriser la lecture.");
          } else if (!(error instanceof Error && error.name === "AbortError")) {
            retry();
          }
        } finally {
          playPending = false;
        }
      };

      const resume = () => {
        // Audio controls can retry an autoplay prompt, but must not rebuild HLS.
        if (blocked) void play();
      };
      resumeRef.current = resume;

      const showPlaying = () => {
        if (!active || showingPlayback) return;
        showingPlayback = true;
        if (video) video.dataset.transport = "direct";
        onState("playing");
      };
      const onWaiting = () => {
        if (!active || blocked || !showingPlayback) return;
        showingPlayback = false;
        onState("loading");
      };
      const onPlaying = () => {
        if (!active || !attached) return;
        blocked = false;
        showPlaying();
      };
      const onVisible = () => {
        if (active && video) progress(video.currentTime, performance.now(), false);
      };
      const check = setInterval(() => {
        if (!active || !video) return;
        const health = progress(video.currentTime, performance.now(), !document.hidden && !blocked);
        if (health.advanced && attached && !video.paused) {
          failures = 0;
          showPlaying();
        }
        if (health.expired) retry();
      }, HLS_HEALTH_CHECK_MS);

      function cleanup() {
        if (!active || !video) return;
        active = false;
        controller.abort();
        clearInterval(check);
        delete video.dataset.transport;
        document.removeEventListener("visibilitychange", onVisible);
        document.removeEventListener("pointerdown", resume, true);
        video.removeEventListener("playing", onPlaying);
        video.removeEventListener("waiting", onWaiting);
        video.removeEventListener("loadedmetadata", play);
        video.removeEventListener("error", retry);
        video.removeEventListener("ended", retry);
        if (resumeRef.current === resume) resumeRef.current = null;
        if (personal) {
          video.textTracks.removeEventListener("addtrack", syncCaptions);
          video.removeEventListener("loadedmetadata", syncCaptions);
          if (syncCaptionsRef.current === syncCaptions) syncCaptionsRef.current = null;
        }
        hls?.destroy();
        video.pause();
        video.removeAttribute("src");
        video.removeAttribute("crossorigin");
        video.load();
      }

      video.addEventListener("playing", onPlaying);
      video.addEventListener("waiting", onWaiting);
      video.addEventListener("error", retry);
      video.addEventListener("ended", retry);
      document.addEventListener("visibilitychange", onVisible);
      document.addEventListener("pointerdown", resume, true);
      current = { cleanup };

      void (async () => {
        try {
          // Recheck the public source after a disconnect. Never relay media through the Pi.
          const response = await fetch(`/api/video/channels/${channel.id}${personal ? "?view=mobile" : ""}`, {
            cache: "no-store",
            signal: controller.signal,
          });
          if (!active) return;
          if ([401, 403, 404, 409].includes(response.status)) {
            cleanup();
            onState("error", response.status === 401 || response.status === 403 ? "Session expirée. Reconnecte-toi pour regarder ce direct." : "Source non compatible avec le direct.");
            return;
          }
          const data = (await response.json()) as { playbackUrl?: string; restrictedOrigins?: string[] };
          if (!active) return;
          if (!response.ok || !data.playbackUrl) {
            retry();
            return;
          }
          video.crossOrigin = "anonymous";
          attached = true;
          if (data.restrictedOrigins && !Hls.isSupported()) {
            cleanup();
            onState("error", "Ce navigateur ne peut pas lire cette source du catalogue.");
            return;
          }
          if (nativeHls && !data.restrictedOrigins) {
            video.addEventListener("loadedmetadata", play, { once: true });
            video.src = data.playbackUrl;
            return;
          }

          const boundOrigins = data.restrictedOrigins && new Set(data.restrictedOrigins);
          hls = new Hls({
            ...(boundOrigins && {
              loader: FetchLoader,
              fetchSetup: async (context, options: RequestInit) => {
                const url = new URL(context.url);
                if (!boundOrigins.has(url.origin) || url.username || url.password) {
                  throw new Error("Ressource HLS hors du serveur validé");
                }
                return new Request(url, { ...options, redirect: "error", credentials: "omit", referrerPolicy: "no-referrer" });
              },
            }),
            enableWorker: true,
            enableWebVTT: personal,
            enableIMSC1: personal,
            enableCEA708Captions: personal,
            renderTextTracksNatively: personal,
            capLevelToPlayerSize: personal,
            lowLatencyMode: false,
            backBufferLength: profile.backSeconds,
            maxBufferLength: profile.forwardSeconds,
            maxMaxBufferLength: profile.maximumSeconds,
            maxBufferSize: profile.maximumBytes,
            liveSyncDurationCount: 4,
            liveMaxLatencyDurationCount: 12,
            maxBufferHole: 0.5,
          });
          if (personal) hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => queueMicrotask(syncCaptions));
          hls.on(Hls.Events.MANIFEST_PARSED, () => void play());
          hls.on(Hls.Events.ERROR, (_event, details) => {
            if (details.fatal) retry();
          });
          hls.loadSource(data.playbackUrl);
          if (active) hls.attachMedia(video);
        } catch {
          if (active) retry();
        }
      })();
    }

    onState("loading");
    const startup = startDelayMs > 0 ? setTimeout(start, startDelayMs) : undefined;
    if (startup === undefined) start();

    return () => {
      stopped = true;
      if (startup !== undefined) clearTimeout(startup);
      if (reconnectTimer !== undefined) clearTimeout(reconnectTimer);
      current?.cleanup();
      onState("idle");
    };
  }, [channel.id, channel.playbackRevision, concurrentStreams, onState, personal, startDelayMs]);

  return (
    <video
      ref={videoRef}
      className="nr-hls-video"
      muted={muted}
      autoPlay
      playsInline
      preload="auto"
      aria-label={`Flux vidéo ${channel.name}`}
    />
  );
}
