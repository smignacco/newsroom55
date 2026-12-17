import { createHash } from "node:crypto";
import { storedDirect } from "./direct-catalog-state.mjs";
import type { getDb } from "@/lib/database";
import type { PublicChannel, VideoAdapterId } from "./player";

export type ChannelDescriptorRow = {
  id: number; name: string; adapter: VideoAdapterId; stream_ref: string | null;
  stream_referrer: string | null; catalog_source: string | null; tvg_id: string | null;
  is_default: number; status: string;
};

export function describePublicChannel(db: ReturnType<typeof getDb>, row: ChannelDescriptorRow): PublicChannel {
  const direct = storedDirect(db, row);
  return {
    id: row.id, name: row.name, adapter: row.adapter, configured: Boolean(row.stream_ref),
    directAvailable: Boolean(direct),
    ...(direct && { playbackRevision: createHash("sha256").update(JSON.stringify([direct.url, direct.origins])).digest("hex").slice(0, 16) }),
    ...(direct?.scoped && { mediaOrigins: direct.origins }),
    isDefault: Boolean(row.is_default), status: row.status,
  };
}
