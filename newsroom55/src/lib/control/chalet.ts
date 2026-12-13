import { getSetting } from "@/lib/database";
import { publicChannels } from "@/lib/video/player";
import { getBoardControlState } from "./state";
import { clampBoardVolume } from "./volume";

export const CHALET_VOLUME = "chalet_volume";
export function getChaletVolume() {
  return clampBoardVolume(getSetting(CHALET_VOLUME, "40"));
}

export function getChaletState() {
  const channels = publicChannels().filter(channel => channel.adapter === "hls" && channel.configured);
  const control = getBoardControlState();
  const selected = control.channelIds.flatMap(id => channels.find(channel => channel.id === id) ?? []);
  const shown = selected.length ? selected : channels.slice(0, 4);
  const has = (id: number | null) => shown.some(channel => channel.id === id);
  return {
    channels: shown,
    mediaOrigins: [...new Set(shown.flatMap(channel => channel.mediaOrigin ? [channel.mediaOrigin] : []))].sort(),
    audioChannelId: has(control.audioChannelId) ? control.audioChannelId : null,
    focusChannelId: has(control.focusChannelId) ? control.focusChannelId : shown[0]?.id ?? null,
    layoutMode: control.layoutMode,
    muted: control.muted || !has(control.audioChannelId),
    volume: getChaletVolume(),
  };
}

export type ChaletState = ReturnType<typeof getChaletState>;
