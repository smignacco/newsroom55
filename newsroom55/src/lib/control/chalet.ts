import { getDb, getSetting } from "@/lib/database";
import type { PublicChannel } from "@/lib/video/player";
import { getBoardControlState } from "./state";
import { clampBoardVolume } from "./volume";

export const CHALET_VOLUME = "chalet_volume";
export function getChaletVolume() {
  return clampBoardVolume(getSetting(CHALET_VOLUME, "40"));
}

export function getChaletState() {
  const rows = getDb().prepare(`
    SELECT id, name, is_default FROM tv_channels
    WHERE enabled = 1 AND adapter = 'hls' AND stream_ref IS NOT NULL
      AND (catalog_source = 'iptv-org-ca' OR catalog_source LIKE 'iptv-org:%')
    ORDER BY is_default DESC, id ASC
  `).all() as {id: number; name: string; is_default: number}[];
  const channels: PublicChannel[] = rows.map(({ id, name, is_default }) => ({
    id, name, adapter: "hls", configured: true, isDefault: Boolean(is_default), status: "ready",
  }));
  const control = getBoardControlState();
  const selected = control.channelIds.flatMap(id => channels.find(channel => channel.id === id) ?? []);
  const shown = selected.length ? selected : channels.slice(0, 4);
  const has = (id: number | null) => shown.some(channel => channel.id === id);
  return {
    channels: shown,
    audioChannelId: has(control.audioChannelId) ? control.audioChannelId : null,
    focusChannelId: has(control.focusChannelId) ? control.focusChannelId : shown[0]?.id ?? null,
    layoutMode: control.layoutMode,
    muted: control.muted || !has(control.audioChannelId),
    volume: getChaletVolume(),
  };
}

export type ChaletState = ReturnType<typeof getChaletState>;
