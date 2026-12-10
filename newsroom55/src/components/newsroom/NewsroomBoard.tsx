"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { BoardSnapshot } from "@/lib/board-snapshot";
import type { BoardControlState } from "@/lib/control/state";
import type { NewsStory } from "@/lib/news/aggregator";
import type { Quote } from "@/lib/markets/provider";
import { BroadcastHeader } from "@/components/newsroom/BroadcastHeader";
import { useDoorbellPreview } from "@/components/newsroom/useDoorbellPreview";
import { LiveChannel } from "@/components/newsroom/LiveChannel";
import { RightRail } from "@/components/newsroom/RightRail";
import { BreakingNews } from "@/components/newsroom/BreakingNews";
import { MarketTicker } from "@/components/newsroom/MarketTicker";
import { StatusStrip } from "@/components/newsroom/StatusStrip";
import type { PlaybackState } from "@/components/newsroom/HlsPlayer";
import {
  clampBoardVolume,
  DEFAULT_BOARD_VOLUME,
  parseVolumeApplied,
  type VolumeApplied,
} from "@/lib/control/volume";

function articleUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export function NewsroomBoard({
  initial,
  initialControl,
}: {
  initial: BoardSnapshot;
  initialControl: BoardControlState;
}) {
  const [snapshot, setSnapshot] = useState(initial);
  const doorbellEventId = useDoorbellPreview();
  const [online, setOnline] = useState(true);
  const [category, setCategory] = useState<string | null>(null);
  const [selector, setSelector] = useState(false);
  const [selectedChannelIds, setSelectedChannelIds] = useState<number[]>(
    initialControl.channelIds.length
      ? initialControl.channelIds
      : [
          initial.channels.find((channel) => channel.isDefault)?.id ??
            initial.channels[0]?.id,
        ].filter((id): id is number => id !== undefined),
  );
  const [audioChannelId, setAudioChannelId] = useState<number | null>(
    initialControl.audioChannelId,
  );
  const [layoutMode, setLayoutMode] = useState(initialControl.layoutMode);
  const [focusChannelId, setFocusChannelId] = useState<number | null>(
    initialControl.focusChannelId,
  );
  const [muted, setMuted] = useState(initialControl.muted);
  const [outputVolume, setOutputVolume] = useState(
    clampBoardVolume(initial.appearance.boardVolume ?? DEFAULT_BOARD_VOLUME),
  );
  const [volumeApplied, setVolumeApplied] = useState<VolumeApplied>("player");
  const [paused, setPaused] = useState(false);
  const [story, setStory] = useState<NewsStory | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [settings, setSettings] = useState(false);
  const [displaySleeping, setDisplaySleeping] = useState(false);
  const [interacting, setInteracting] = useState(false);
  const [videoState, setVideoState] = useState<PlaybackState>("idle");
  const volumeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const controlRevision = useRef(initialControl.revision);
  const muteToggleRevision = useRef(initialControl.muteToggleRevision);
  const displayCommandRevision = useRef(initialControl.displayCommandRevision);
  const resolvingStoryId = useRef<number | null>(null);
  const stories = useRef(initial.stories);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/board", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as BoardSnapshot;
      setSnapshot(data);
      setOnline(true);
    } catch {
      setOnline(false);
    }
  }, []);

  const postBoardVolume = useCallback(
    async (body: { level: number } | { restore: true }) => {
      try {
        const response = await fetch("/api/board/volume", {
          method: "POST",
          cache: "no-store",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!response.ok) {
          setVolumeApplied("player");
          return;
        }
        const payload = (await response.json()) as {
          level?: number;
          applied?: unknown;
        };
        if (typeof payload.level === "number") {
          setOutputVolume(clampBoardVolume(payload.level));
        }
        setVolumeApplied(parseVolumeApplied(payload.applied) ?? "player");
      } catch {
        setVolumeApplied("player");
      }
    },
    [],
  );

  const onOutputVolume = useCallback(
    (level: number) => {
      const next = clampBoardVolume(level);
      setOutputVolume(next);
      if (volumeTimer.current !== undefined) clearTimeout(volumeTimer.current);
      volumeTimer.current = setTimeout(() => {
        volumeTimer.current = undefined;
        void postBoardVolume({ level: next });
      }, 180);
    },
    [postBoardVolume],
  );

  useEffect(() => {
    const restore = () => {
      if (document.hidden) return;
      void postBoardVolume({ restore: true });
    };
    restore();
    let restoreTimer: ReturnType<typeof setTimeout> | undefined;
    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      if (restoreTimer !== undefined) clearTimeout(restoreTimer);
      restoreTimer = setTimeout(restore, 400);
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) restore();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      if (restoreTimer !== undefined) clearTimeout(restoreTimer);
      if (volumeTimer.current !== undefined) clearTimeout(volumeTimer.current);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [postBoardVolume]);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      void refresh();
    };
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const poll = setInterval(() => {
      if (document.hidden) return;
      void refresh();
    }, 20_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      clearInterval(poll);
    };
  }, [refresh]);

  useEffect(() => {
    stories.current = snapshot.stories;
  }, [snapshot.stories]);

  useEffect(() => {
    const pollControl = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/control", { cache: "no-store" });
        if (!response.ok) return;
        const control = (await response.json()) as BoardControlState;
        if (control.displayCommandRevision !== displayCommandRevision.current) {
          if (control.displayCommand === "reload") {
            displayCommandRevision.current = control.displayCommandRevision;
            window.location.reload();
            return;
          }
          if (control.displayCommand === "close-story") {
            displayCommandRevision.current = control.displayCommandRevision;
            setStory(null);
          } else if (
            control.displayCommand === "open-story" &&
            control.displayStoryId !== null
          ) {
            const selectedStory = stories.current.find(
              (candidate) => candidate.id === control.displayStoryId,
            );
            if (selectedStory) {
              displayCommandRevision.current = control.displayCommandRevision;
              setStory(selectedStory);
            } else if (resolvingStoryId.current === null) {
              const pendingRevision = control.displayCommandRevision;
              const pendingStoryId = control.displayStoryId;
              resolvingStoryId.current = pendingStoryId;
              try {
                const storyResponse = await fetch(`/api/news/${pendingStoryId}`, {
                  cache: "no-store",
                });
                if (storyResponse.ok) {
                  const payload = (await storyResponse.json()) as {
                    story: NewsStory;
                  };
                  if (displayCommandRevision.current < pendingRevision) {
                    displayCommandRevision.current = pendingRevision;
                    setStory(payload.story);
                  }
                }
              } finally {
                if (resolvingStoryId.current === pendingStoryId) {
                  resolvingStoryId.current = null;
                }
              }
            }
          }
        }
        if (control.revision <= controlRevision.current) return;
        const toggleDelta = control.muteToggleRevision - muteToggleRevision.current;
        const onlyPhysicalMute = toggleDelta > 0 &&
          control.revision - controlRevision.current <= toggleDelta;
        controlRevision.current = control.revision;
        muteToggleRevision.current = control.muteToggleRevision;
        if (onlyPhysicalMute) {
          if (toggleDelta % 2 === 1) setMuted((muted) => !muted);
          return;
        }
        setSelectedChannelIds(control.channelIds);
        setAudioChannelId(control.audioChannelId);
        setLayoutMode(control.layoutMode);
        setFocusChannelId(control.focusChannelId);
        setMuted(control.muted);
      } catch {
        // The regular board health poll reports connectivity.
      }
    };
    const interval = window.setInterval(() => void pollControl(), 1500);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    let idle: number | undefined;
    const bump = () => {
      setInteracting(true);
      window.clearTimeout(idle);
      idle = window.setTimeout(() => setInteracting(false), 5000);
    };
    window.addEventListener("pointerdown", bump);
    return () => {
      window.removeEventListener("pointerdown", bump);
      window.clearTimeout(idle);
    };
  }, []);

  const headlines = useMemo(() => {
    if (!category) return snapshot.headlines;
    return snapshot.stories.filter((s) => s.category === category);
  }, [category, snapshot]);

  const performance = snapshot.appearance.animations === "reduced";
  const selectedArticleUrl = articleUrl(story?.url ?? null);
  const selectedChannels = selectedChannelIds.flatMap((id) => {
    const channel = snapshot.channels.find((candidate) => candidate.id === id);
    return channel ? [channel] : [];
  });

  return (
    <div
      className={`nr-board ${performance ? "performance" : ""} ${
        snapshot.giverny.breakingBanner === "banner" ? "has-breaking-banner" : ""
      }`}
      style={{ fontSize: `${snapshot.appearance.textScale}%` }}
    >
      <BroadcastHeader timezone={snapshot.appearance.timezone} />
      <LiveChannel
        doorbellEventId={displaySleeping ? null : doorbellEventId}
        channels={snapshot.channels}
        selectedChannels={selectedChannels}
        audioChannelId={audioChannelId}
        layoutMode={layoutMode}
        focusChannelId={focusChannelId}
        interacting={interacting}
        selectorOpen={selector}
        onOpenSelector={() => setSelector(true)}
        onCloseSelector={() => setSelector(false)}
        onSelectChannels={(channels) => {
          setSelectedChannelIds(channels.map((channel) => channel.id));
          if (!channels.some((channel) => channel.id === audioChannelId)) {
            setAudioChannelId(channels[0]?.id ?? null);
          }
          if (!channels.some((channel) => channel.id === focusChannelId)) {
            setFocusChannelId(channels[0]?.id ?? null);
          }
          if (channels.length < 2) setLayoutMode("grid");
          setSelector(false);
        }}
        onSetLayoutMode={(mode) => {
          if (mode === "focus" && selectedChannels.length < 2) return;
          setLayoutMode(mode);
          if (mode === "focus" && focusChannelId === null) {
            setFocusChannelId(selectedChannelIds[0] ?? null);
          }
        }}
        onSetFocusChannel={(channelId) => {
          setFocusChannelId(channelId);
          setLayoutMode("focus");
        }}
        onSetTileAudio={(channelId, enabled) => {
          if (enabled) {
            setAudioChannelId(channelId);
            setMuted(false);
          } else if (audioChannelId === channelId) {
            setMuted(true);
          }
        }}
        onPlaybackState={setVideoState}
        muted={muted}
        outputVolume={outputVolume}
        volumeApplied={volumeApplied}
        onOutputVolume={onOutputVolume}
        onToggleMute={() => setMuted((m) => !m)}
        onFullscreen={() => {
          const el = document.documentElement;
          if (!document.fullscreenElement) void el.requestFullscreen?.();
          else void document.exitFullscreen?.();
        }}
      />
      <RightRail
        pulseEnabled={snapshot.personalPulse.enabled}
        givernyEnabled={snapshot.giverny.enabled}
        givernyHeight={snapshot.giverny.height}
        newsFeed={{
          headlines,
          category,
          timezone: snapshot.appearance.timezone,
          lastRefresh: snapshot.newsHealth.lastFetch,
          refreshIntervalSec: snapshot.appearance.newsRefreshIntervalSec,
          breaking: snapshot.alert,
          breakingMode: snapshot.giverny.breakingBanner,
          onCategory: setCategory,
          onOpen: setStory,
        }}
      />
      {snapshot.giverny.breakingBanner === "banner" ? (
        <BreakingNews story={snapshot.alert} timezone={snapshot.appearance.timezone} />
      ) : null}
      <MarketTicker
        quotes={snapshot.markets.quotes}
        board={snapshot.markets.board}
        providerName={snapshot.markets.providerName}
        paused={paused}
        onTogglePause={() => setPaused((p) => !p)}
        onOpen={setQuote}
      />
      <StatusStrip
        online={online}
        news={snapshot.newsHealth}
        markets={snapshot.markets}
        videoState={videoState}
        timezone={snapshot.appearance.timezone}
        onDesk={() => setSettings(true)}
      />
      <button
        type="button"
        className="nr-board-sleep-button"
        onClick={() => setDisplaySleeping(true)}
        aria-label="Mettre l’affichage en veille"
        title="Mettre l’affichage NEWSROOM en veille"
      >
        <span aria-hidden>◉</span>
        Veille
      </button>

      {displaySleeping ? (
        <button
          type="button"
          className="nr-board-sleep-overlay"
          onClick={() => setDisplaySleeping(false)}
          aria-label="Réactiver l’affichage"
        >
          <span>Toucher pour réactiver NEWSROOM</span>
        </button>
      ) : null}

      {story ? (
        <div className="nr-story-modal" onClick={() => setStory(null)}>
          <div
            className="nr-story-modal-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="nr-story-title"
            onClick={(event) => event.stopPropagation()}
          >
            <section className="nr-story-modal-copy">
              <div className="nr-kicker">
                {story.category} · {story.priority === "BREAKING" ? "ALERTE" : story.priority}
              </div>
              <h3 id="nr-story-title">{story.title}</h3>
              <p>
                {story.summary ||
                  "Ouvrez la page de l’éditeur pour lire l’article complet. Seuls le titre et les métadonnées sont affichés ici."}
              </p>
              <div className="nr-meta">
                <span>{story.source}</span>
                {selectedArticleUrl ? (
                  <a href={selectedArticleUrl} target="_blank" rel="noopener noreferrer">
                    Article original
                  </a>
                ) : null}
              </div>
              <button type="button" className="nr-chip" onClick={() => setStory(null)}>
                Fermer
              </button>
            </section>
            <section className="nr-story-modal-site" aria-label="Site de l’éditeur">
              {selectedArticleUrl ? (
                <>
                  <iframe
                    title={`Article de ${story.source}`}
                    src={selectedArticleUrl}
                    sandbox="allow-scripts allow-forms allow-popups"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                  />
                  <p>
                    Certains éditeurs bloquent l’affichage intégré. Utilisez « Article
                    original » dans ce cas.
                  </p>
                </>
              ) : (
                <p>Aucune page Web valide n’est disponible pour cette nouvelle.</p>
              )}
            </section>
          </div>
        </div>
      ) : null}

      {quote ? (
        <div className="nr-drawer" onClick={() => setQuote(null)}>
          <div className="nr-drawer-panel" onClick={(e) => e.stopPropagation()}>
            <div className="nr-kicker">
              {quote.status === "LIVE"
                ? "DIRECT"
                : quote.status === "DELAYED"
                  ? "DIFFÉRÉ"
                  : "INDISPONIBLE"}
            </div>
            <h3>
              {quote.displayName} · {quote.symbol}
            </h3>
            <p>
              {quote.price == null
                ? "Aucun cours fiable n’est disponible. Les prix ne sont jamais inventés."
                : `${quote.price} ${quote.currency}`}
            </p>
            <div className="nr-meta">
              <span>Fournisseur {quote.provider}</span>
              <span>{quote.asOf ?? "aucun horodatage"}</span>
            </div>
            <div style={{ marginTop: "1rem" }}>
              <button type="button" className="nr-chip" onClick={() => setQuote(null)}>
                Fermer
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {settings ? (
        <div className="nr-drawer" onClick={() => setSettings(false)}>
          <div className="nr-drawer-panel" onClick={(e) => e.stopPropagation()}>
            <h3>Réglages</h3>
            <p>L’apparence et les sources sont gérées dans la console protégée /admin.</p>
            <Link href="/admin">Ouvrir l’administration</Link>
            <div style={{ marginTop: "1rem" }}>
              <button type="button" className="nr-chip" onClick={() => setSettings(false)}>
                Fermer
              </button>
            </div>
          </div>
        </div>
      ) : null}

    </div>
  );
}
