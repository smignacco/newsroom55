import { NextResponse } from "next/server";
import { boot } from "@/lib/boot";
import { getDb } from "@/lib/database";
import { readSession } from "@/lib/security/auth";
import { activeCatalogCondition } from "@/lib/video/remote-catalog.mjs";
import { storedDirect } from "@/lib/video/direct-catalog-state.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ChannelRow = {
  id: number;
  name: string;
  adapter: string;
  stream_ref: string | null;
  stream_referrer: string | null;
  catalog_source: string | null;
  tvg_id: string | null;
};

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const mobile = new URL(request.url).searchParams.get("view") === "mobile";
  if (mobile && !(await readSession())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "cache-control": "private, no-store" } });
  }
  await boot();
  const { id } = await context.params;
  const channelId = Number(id);
  if (!Number.isInteger(channelId) || channelId < 1) {
    return NextResponse.json({ error: "Invalid channel id" }, { status: 400 });
  }
  const db = getDb();
  const channel = db
    .prepare(
      `SELECT id, name, adapter, stream_ref, stream_referrer, catalog_source, tvg_id
       FROM tv_channels c WHERE id = ? AND ${mobile ? `(${activeCatalogCondition})` : "enabled = 1"}`,
    )
    .get(channelId) as ChannelRow | undefined;
  if (!channel) return NextResponse.json({ error: "Channel is not enabled" }, { status: 404 });
  if (
    channel.catalog_source !== "iptv-org-ca" &&
    !channel.catalog_source?.startsWith("iptv-org:")
  ) {
    return NextResponse.json({ error: "Playback is limited to the verified catalogue integration" }, { status: 409 });
  }
  if (channel.adapter !== "hls" || !channel.stream_ref) {
    return NextResponse.json({ error: "This channel does not use a supported HLS stream" }, { status: 409 });
  }

  const direct = storedDirect(db, channel);
  if (!direct) return NextResponse.json(
    { error: "Source non compatible avec le direct." }, { status: 409 },
  );

  return NextResponse.json(
    {
      channel: { id: channel.id, name: channel.name },
      playbackUrl: direct.url,
      ...(direct.scoped && { restrictedOrigins: direct.origins }),
      mode: "hls",
      compatibility: "unverified",
    },
    { headers: { "cache-control": mobile ? "private, no-store" : "no-store" } },
  );
}
