import { describePublicChannel, type ChannelDescriptorRow } from "./public-descriptor";
import { getDb } from "@/lib/database";

export type VideoAdapterId = "none" | "hls" | "rtmp" | "rtsp" | "webrtc";

export type PublicChannel = {
  id: number;
  name: string;
  adapter: VideoAdapterId;
  configured: boolean;
  directAvailable?: boolean;
  mediaOrigins?: string[];
  playbackRevision?: string;
  isDefault: boolean;
  status: string;
};

export type PlayerAdapter = {
  id: VideoAdapterId;
  label: string;
  /** Browser support is implemented only for HLS; RoomOS hardware support remains untested. */
  clientPlayable: boolean;
};

export const ADAPTERS: PlayerAdapter[] = [
  { id: "none", label: "Waiting / unconfigured", clientPlayable: false },
  { id: "hls", label: "HLS (native / Media Source)", clientPlayable: true },
  { id: "webrtc", label: "WebRTC (future)", clientPlayable: false },
  { id: "rtmp", label: "RTMP via server relay (future)", clientPlayable: false },
  { id: "rtsp", label: "RTSP via server relay (future)", clientPlayable: false },
];

export function publicChannels(): PublicChannel[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, name, adapter, stream_ref, stream_referrer, catalog_source, tvg_id, is_default, status FROM tv_channels WHERE enabled = 1 ORDER BY is_default DESC, id ASC`,
    )
    .all() as ChannelDescriptorRow[];
  return rows.map(row => describePublicChannel(db, row));
}
