"use client";

import { LiveGridMark, LiveGridWordmark } from "../brand/LiveGridBrand";
import type { DisplayView } from "@/lib/control/display-view";
import { useEffect, useState, type ReactNode } from "react";
import { CatalogPicker, type CatalogChoice } from "./CatalogPicker";
import type { BoardControlState } from "@/lib/control/state";
import { nextRemotePowerControl } from "@/lib/control/remote";
import { fillChannelIds } from "@/lib/control/layout";
import type { NewsStory } from "@/lib/news/aggregator";
import type { PublicChannel } from "@/lib/video/player";

type HealthDisplaySettings = {
  enabled: boolean;
  privacyMode: boolean;
  showAverage: boolean;
  showPhases: boolean;
  showActiveEnergy: boolean;
};

type HealthToggleKey = keyof HealthDisplaySettings;
type RemoteControlState = BoardControlState & {
  roomOsSynchronized?: boolean;
  tvVolume?: number;
  displayView?: DisplayView;
};

type Action =
  | "mute"
  | "power"
  | "wake"
  | "volume-up"
  | "volume-down"
  | "tv-volume"
  | "display-view"
  | `layout-${number}`
  | `source-${number}`
  | "audio"
  | `audio-${number}`
  | `focus-${number}`
  | `health-${HealthToggleKey}`
  | `story-${number}`
  | "mode-grid"
  | "mode-focus"
  | "reload-board"
  | "close-story";

export function RemoteControl({
  csrf,
  initialState,
  channels: initialChannels,
  initialHealth,
  stories,
  apiBase = "",
  embedded = false,
  footer,
  inline = false,
  onUnauthorized,
}: {
  csrf: string;
  initialState: RemoteControlState;
  channels: PublicChannel[];
  initialHealth: HealthDisplaySettings;
  stories: NewsStory[];
  apiBase?: string;
  embedded?: boolean;
  footer?: ReactNode;
  inline?: boolean;
  onUnauthorized?: () => void;
}) {
  const [channels, setChannels] = useState(initialChannels);
  const [catalogSlot, setCatalogSlot] = useState<number | null>(null);
  const [state, setState] = useState<RemoteControlState>(initialState);
  const [health, setHealth] = useState(initialHealth);
  const [pending, setPending] = useState<Action | null>(null);
  const [error, setError] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [notice, setNotice] = useState("");
  const [connected, setConnected] = useState(true);
  const [roomOsSynchronized, setRoomOsSynchronized] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(new Date());

  useEffect(() => {
    if (pending !== null) return;
    let cancelled = false;
    const sync = async () => {
      try {
        const response = await fetch(`${apiBase}/api/admin/control`, {
          cache: "no-store",
        });
        if (response.status === 401) { if (!cancelled) onUnauthorized?.(); return; }
        if (!response.ok) throw new Error("sync failed");
        const next = (await response.json()) as RemoteControlState;
        if (!cancelled) {
          setState(next);
          setConnected(true);
          setRoomOsSynchronized(Boolean(next.roomOsSynchronized));
          setLastSyncedAt(new Date());
        }
      } catch {
        if (!cancelled) setConnected(false);
      }
    };
    void sync();
    const interval = window.setInterval(() => {
      if (!document.hidden) void sync();
    }, 5_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [pending, apiBase, onUnauthorized]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 3_000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  async function update(payload: object, action: Action, success = "", reportError = setError) {
    setPending(action);
    reportError("");
    setNotice("");
    try {
      const response = await fetch(`${apiBase}/api/admin/control`, {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => null)) as
        | BoardControlState
        | { error?: string }
        | null;
      if (!response.ok) {
        if (response.status === 401) onUnauthorized?.();
        reportError(data && "error" in data && data.error ? data.error : "La commande a échoué.");
        return false;
      }
      setState(current => ({ ...current, ...data as RemoteControlState }));
      setConnected(true);
      setLastSyncedAt(new Date());
      if (success) setNotice(success);
      return true;
    } catch {
      reportError("Impossible de joindre le serveur.");
      return false;
    } finally {
      setPending(null);
    }
  }

  async function updateHealth(key: HealthToggleKey, value: boolean) {
    const action: Action = `health-${key}`;
    setPending(action);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`${apiBase}/api/admin/health`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({ settings: { [key]: value } }),
      });
      const data = (await response.json().catch(() => null)) as
        | { error?: string }
        | null;
      if (!response.ok) {
        if (response.status === 401) onUnauthorized?.();
        setError(data?.error || "La configuration n’a pas pu être enregistrée.");
        return;
      }
      setHealth((current) => ({ ...current, [key]: value }));
      const reload = await fetch(`${apiBase}/api/admin/control`, {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-csrf-token": csrf },
        body: JSON.stringify({ displayCommand: "reload" }),
      });
      if (!reload.ok) {
        setError("Configuration enregistrée, mais le tableau n’a pas pu être rechargé.");
        return;
      }
      const next = (await reload.json()) as RemoteControlState;
      setState(current => ({ ...current, ...next }));
      setNotice("Affichage personnel mis à jour sur le tableau.");
    } catch {
      setError("Impossible de joindre le serveur.");
    } finally {
      setPending(null);
    }
  }

  const selectedIds = state.channelIds.length
    ? state.channelIds
    : state.channelId !== null
      ? [state.channelId]
      : [];
  const activeChannel = channels.find((channel) => channel.id === state.audioChannelId);
  const selectedChannels = selectedIds.flatMap((channelId) => {
    const channel = channels.find((candidate) => candidate.id === channelId);
    return channel ? [channel] : [];
  });
  const nextPower = nextRemotePowerControl(state.powerState);

  function setLayout(count: number) {
    const next = fillChannelIds(
      selectedIds,
      channels.filter((channel) => channel.directAvailable !== false).map((channel) => channel.id),
      count,
    );
    if (!next.length) return;
    const audioChannelId =
      state.audioChannelId !== null && next.includes(state.audioChannelId)
        ? state.audioChannelId
        : next[0];
    const focusChannelId =
      state.focusChannelId !== null && next.includes(state.focusChannelId)
        ? state.focusChannelId
        : next[0];
    void update(
      {
        channelIds: next,
        audioChannelId,
        focusChannelId,
        layoutMode: count < 2 ? "grid" : state.layoutMode,
      },
      `layout-${count}`,
      `Multivue ajustée à ${count} source${count > 1 ? "s" : ""}.`,
    );
  }

  function openCatalog(slot: number | null) {
    setCatalogError("");
    setError("");
    setCatalogSlot(slot);
  }

  async function setSource(slot: number, channelId: number, choice?: CatalogChoice) {
    const next = [...selectedIds];
    const duplicate = next.indexOf(channelId);
    if (duplicate >= 0 && slot === next.length) {
      (choice ? setCatalogError : setError)("Cette chaîne est déjà affichée. Choisis une autre chaîne pour ajouter une source.");
      return;
    }
    if (duplicate >= 0 && duplicate !== slot) {
      [next[slot], next[duplicate]] = [next[duplicate], next[slot]];
    } else {
      next[slot] = channelId;
    }
    const audioChannelId =
      state.audioChannelId !== null && next.includes(state.audioChannelId)
        ? state.audioChannelId
        : next[0];
    const focusChannelId =
      state.focusChannelId !== null && next.includes(state.focusChannelId)
        ? state.focusChannelId
        : next[0];
    const applied = await update(
      { channelIds: next, audioChannelId, focusChannelId, ...(choice ? { catalogChannelId: choice.id } : {}) },
      `source-${slot}`,
      `Source ${slot + 1} mise à jour.`,
      choice ? setCatalogError : setError,
    );
    if (applied && choice) {
      setChannels(current => current.some(channel => channel.id === choice.id) ? current : [
        ...current, { id: choice.id, name: choice.name, adapter: "hls", configured: true,
          directAvailable: true, isDefault: false, status: "catalogued-unverified" },
      ]);
      setCatalogSlot(null);
    }
  }
  const Wrapper = inline ? "div" : "main";
  return (
    <Wrapper className={`remote-shell${embedded ? " remote-embedded" : ""}${inline ? " remote-inline" : ""}`}>
      {!inline && <header className="remote-header">
        <div className="lg-remote-lockup">
          <LiveGridMark className="lg-remote-mark" />
          <div>
            <div className="remote-brand"><LiveGridWordmark /></div>
            <h1>Télécommande</h1>
          </div>
        </div>
        <div className="remote-connection">
          <div className="lg-remote-status">
            <span aria-live="polite">{!connected ? "Serveur hors ligne" : roomOsSynchronized
              ? "Board synchronisé" : "État du Board indisponible"}</span>
            {connected && roomOsSynchronized && lastSyncedAt && (
              <time dateTime={lastSyncedAt.toISOString()} suppressHydrationWarning>
                {lastSyncedAt.toLocaleTimeString("fr-CA", {
                  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
                })}
              </time>
            )}
          </div>
          <i
            className={`remote-dot ${
              !connected
                ? "is-offline"
                : !roomOsSynchronized
                  ? ""
                  : state.powerState === "active"
                  ? "is-active"
                  : state.powerState === "halfwake"
                    ? "is-halfwake"
                    : ""
            }`}
          />
        </div>
      </header>}

      <div className="remote-content">
      <section id="remote-views" className="remote-control-section remote-section-card remote-now" aria-label="Affichage partagé">
        <div className="remote-section-title"><h2>Affichage partagé</h2><span>Tous les écrans</span></div>
        <div className="remote-quick-grid remote-view-switch">
          {([["newsroom", "Tableau de bord"], ["ski-garceau", "Ski Garceau"]] as const).map(([view, label]) => {
            const selected = (state.displayView ?? "newsroom") === view;
            return <button key={view} type="button" className={selected ? "is-on" : ""}
              aria-pressed={selected} disabled={pending !== null}
              onClick={() => void update({ displayView: view }, "display-view", `${label} : affichage mis à jour.`)}>
              {label}
            </button>;
          })}
        </div>
        {state.displayView !== "ski-garceau" && <div className="remote-status-chips">
          <small>{selectedIds.length} {selectedIds.length === 1 ? "source" : "sources"}</small>
          <small>{state.layoutMode === "focus" ? "Focus" : "Grille"}</small>
          <small>{state.muted ? "Son coupé" : activeChannel?.name ?? "Aucune source audio"}</small>
        </div>}
      </section>

      <section
        className="remote-control-section remote-section-card"
        id="remote-live"
        aria-label="Contrôles rapides"
      >
        <div className="remote-section-title">
          <h2>Son et écran</h2>
        </div>
        <div className="remote-quick-grid">
          <button
            type="button"
            className={`remote-quick-action remote-quick-action-wide ${
              state.muted ? "is-on" : ""
            }`}
            aria-pressed={state.muted}
            disabled={pending !== null}
            onClick={() =>
              void update(
                { muted: !state.muted },
                "mute",
                state.muted ? "Son activé." : "Son coupé.",
              )
            }
          >
            <span>{state.muted ? "SON COUPÉ" : "AUDIO"}</span>
            <strong>{state.muted ? "Réactiver le son" : "Couper le son"}</strong>
          </button>
          <button
            type="button"
            className="remote-quick-action"
            disabled={pending !== null}
            onClick={() =>
              void update(
                { displayCommand: "reload" },
                "reload-board",
                "Rechargement du tableau demandé.",
              )
            }
          >
            <span>AFFICHAGE</span>
            <strong>Recharger l’écran</strong>
          </button>
          <button
            type="button"
            className={`remote-quick-action ${state.powerState !== "active" ? "is-on" : ""}`}
            disabled={pending !== null}
            onClick={() =>
              void update(
                { power: nextPower.command },
                "power",
                state.powerState === "active"
                  ? "Board mis en veille."
                  : state.powerState === "standby"
                    ? "Signalisation réaffichée en Halfwake."
                    : "Board activé.",
              )
            }
          >
            <span>WEBEX BOARD</span>
            <strong>{nextPower.label}</strong>
          </button>
        </div>
        <div className="remote-volume-row">
          <button
            type="button"
            disabled={pending !== null}
            aria-label="Diminuer le volume"
            onClick={() =>
              void update(
                { volume: "down" },
                "volume-down",
                "Volume du Board diminué.",
              )
            }
          >
            −
          </button>
          <div>
            <span>VOLUME DU BOARD</span>
            <strong>{state.muted ? "Son coupé" : "Contrôle du Board"}</strong>
          </div>
          <button
            type="button"
            disabled={pending !== null}
            aria-label="Augmenter le volume"
            onClick={() =>
              void update(
                { volume: "up" },
                "volume-up",
                "Volume du Board augmenté.",
              )
            }
          >
            +
          </button>
        </div>
        <div className="remote-volume-row">
          <button type="button" aria-label="Diminuer le volume des télés" disabled={pending !== null}
            onClick={() => void update({ tvVolume: Math.max(0, (state.tvVolume ?? 40) - 5) }, "tv-volume")}>−</button>
          <div><span>VOLUME DES TÉLÉS</span><strong>{state.tvVolume ?? 40} %</strong></div>
          <button type="button" aria-label="Augmenter le volume des télés" disabled={pending !== null}
            onClick={() => void update({ tvVolume: Math.min(100, (state.tvVolume ?? 40) + 5) }, "tv-volume")}>+</button>
        </div>
        <label className="remote-audio-source">
          <span>Source audio</span>
          <select
            value={state.muted ? "" : (state.audioChannelId ?? "")}
            disabled={pending !== null || selectedIds.length === 0}
            onChange={(event) => {
              const next = event.target.value ? Number(event.target.value) : null;
              void update(
                next === null
                  ? { muted: true }
                  : { audioChannelId: next, muted: false },
                "audio",
                next === null ? "Audio coupé." : "Source audio modifiée.",
              );
            }}
          >
            <option value="">Aucune</option>
            {selectedChannels.map((channel) => (
              <option key={channel.id} value={channel.id}>
                {channel.name}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section
        className="remote-control-section remote-section-card"
        id="remote-sources"
        aria-label="Gestion multivue"
      >
        <div className="remote-section-title">
          <h2>Sources</h2>
          <span>Une à quatre chaînes simultanées</span>
        </div>
        <div className="remote-layout-picker">
          {[1, 2, 3, 4].map((count) => (
            <button
              type="button"
              key={count}
              className={selectedIds.length === count ? "is-selected" : ""}
              aria-label={`${count} ${count === 1 ? "source" : "sources"}`}
              aria-pressed={selectedIds.length === count}
              disabled={pending !== null || channels.length < count}
              onClick={() => setLayout(count)}
            >
              {count}
            </button>
          ))}
        </div>
        <div className="remote-view-picker">
          <button
            type="button"
            className={state.layoutMode === "grid" ? "is-selected" : ""}
            aria-pressed={state.layoutMode === "grid"}
            disabled={pending !== null}
            onClick={() =>
              void update(
                { layoutMode: "grid" },
                "mode-grid",
                "Disposition en grille activée.",
              )
            }
          >
            Grille
          </button>
          <button
            type="button"
            className={state.layoutMode === "focus" ? "is-selected" : ""}
            aria-pressed={state.layoutMode === "focus"}
            disabled={pending !== null || selectedIds.length < 2}
            onClick={() =>
              void update(
                {
                  layoutMode: "focus",
                  focusChannelId: state.focusChannelId ?? selectedIds[0],
                },
                "mode-focus",
                "Mode focus activé.",
              )
            }
          >
            Focus
          </button>
        </div>
        <div className="remote-source-grid">
          {selectedIds.map((channelId, slot) => {
            const channel = channels.find((candidate) => candidate.id === channelId);
            const hasAudio = state.audioChannelId === channelId && !state.muted;
            return (
              <article
                className={`${hasAudio ? "is-audio" : ""} ${
                  state.layoutMode === "focus" && state.focusChannelId === channelId
                    ? "is-focused"
                    : ""
                }`}
                key={`${slot}-${channelId}`}
              >
                <div>
                  <span>SOURCE {slot + 1}</span>
                  <strong>{channel?.name ?? "Chaîne indisponible"}</strong>
                </div>
                <button type="button" aria-label={`Changer la chaîne de la source ${slot + 1}`}
                  aria-expanded={catalogSlot === slot} disabled={pending !== null}
                  onClick={() => openCatalog(catalogSlot === slot ? null : slot)}>
                  {pending === `source-${slot}` && catalogSlot === slot ? "Vérification du direct…" : "Changer de chaîne"}
                </button>
                <div className="remote-source-actions">
                  <button
                    type="button"
                    className={hasAudio ? "is-selected" : ""}
                    disabled={pending !== null}
                    onClick={() =>
                      void update(
                        { audioChannelId: channelId, muted: false },
                        `audio-${channelId}`,
                        `Audio sélectionné : ${channel?.name ?? `source ${slot + 1}`}.`,
                      )
                    }
                  >
                    {hasAudio ? "Audio actif" : "Écouter"}
                  </button>
                  <button
                    type="button"
                    className={
                      state.layoutMode === "focus" && state.focusChannelId === channelId
                        ? "is-selected"
                        : ""
                    }
                    disabled={pending !== null || selectedIds.length < 2}
                    onClick={() =>
                      void update(
                        { layoutMode: "focus", focusChannelId: channelId },
                        `focus-${channelId}`,
                        `Focus : ${channel?.name ?? `source ${slot + 1}`}.`,
                      )
                    }
                  >
                    Focus
                  </button>
                </div>
                {catalogSlot === slot && <CatalogPicker apiBase={apiBase} slot={slot} disabled={pending !== null}
                  error={catalogError} onClose={() => openCatalog(null)} onSelect={choice => void setSource(slot, choice.id, choice)} />}
              </article>
            );
          })}
        </div>
        {selectedIds.length < 4 && (
          <div className="remote-source-grid">
            <button type="button" disabled={pending !== null} aria-expanded={catalogSlot === selectedIds.length}
              onClick={() => openCatalog(catalogSlot === selectedIds.length ? null : selectedIds.length)}>
              {pending === `source-${selectedIds.length}` ? "Vérification du direct…" : "Ajouter une source IPTV"}
            </button>
            {catalogSlot === selectedIds.length && <CatalogPicker apiBase={apiBase} slot={selectedIds.length} disabled={pending !== null}
              error={catalogError} onClose={() => openCatalog(null)}
              onSelect={choice => void setSource(selectedIds.length, choice.id, choice)} />}
          </div>
        )}
      </section>

      <section
        className="remote-control-section remote-section-card"
        id="remote-news"
        aria-label="Nouvelles à l’écran"
      >
        <div className="remote-section-title">
          <h2>Nouvelles</h2>
          <span>Ouvrir sur le Board</span>
        </div>
        <button
          type="button"
          className="remote-close-story"
          disabled={pending !== null}
          onClick={() =>
            void update(
              { displayCommand: "close-story" },
              "close-story",
              "Nouvelle fermée sur le tableau.",
            )
          }
        >
          {pending === "close-story" ? "Fermeture…" : "Fermer la nouvelle à l’écran"}
        </button>
        <div className="remote-story-list">
          {stories.map((item) => (
            <button
              type="button"
              key={item.id}
              disabled={pending !== null}
              onClick={() =>
                void update(
                  { displayCommand: "open-story", storyId: item.id },
                  `story-${item.id}`,
                  "Nouvelle affichée sur le tableau.",
                )
              }
            >
              <span>{item.category} · {item.source}</span>
              <strong>{item.title}</strong>
            </button>
          ))}
        </div>
      </section>

      <section
        className="remote-control-section remote-section-card"
        id="remote-settings"
        aria-label="Affichage du tableau"
      >
        <div className="remote-section-title">
          <h2>Réglages</h2>
          <span>Activity & Sleep</span>
        </div>
        <div className="remote-health-grid">
          {(
            [
              ["enabled", "Afficher le panneau"],
              ["privacyMode", "Mode confidentiel"],
              ["showAverage", "Moyenne sommeil"],
              ["showPhases", "Phases sommeil"],
              ["showActiveEnergy", "Énergie active"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="remote-health-toggle">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={health[key]}
                disabled={pending !== null}
                onChange={(event) => void updateHealth(key, event.target.checked)}
              />
            </label>
          ))}
        </div>
      </section>


      {!embedded && !inline && (
        <aside className="remote-install-hint">
          <span>RACCOURCI IPHONE</span>
          <p>Dans Safari : Partager → Sur l’écran d’accueil.</p>
        </aside>
      )}
      {footer && <footer className="remote-footer">{footer}</footer>}

      </div>
      {error || notice ? <div className="remote-feedback">
        {error ? <div className="remote-error" role="alert">{error}</div> : null}
        {notice ? <div className="remote-notice" role="status">{notice}</div> : null}
      </div> : null}
      {!inline && <nav className="remote-bottom-nav" aria-label="Navigation de la télécommande">
        <a href="#remote-views">Direct</a>
        <a href="#remote-sources">Sources</a>
        <a href="#remote-news">Nouvelles</a>
        <a href="#remote-settings">Réglages</a>
      </nav>}
    </Wrapper>
  );
}
