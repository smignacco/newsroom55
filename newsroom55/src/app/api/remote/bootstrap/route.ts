import { NextResponse } from "next/server";
import { boot } from "@/lib/boot";
import { getDisplayView } from "@/lib/control/display-view";
import { getChaletVolume } from "@/lib/control/chalet";
import { getBoardControlState } from "@/lib/control/state";
import { healthSettings } from "@/lib/health/service";
import { listStories } from "@/lib/news/aggregator";
import { publicChannels } from "@/lib/video/player";
import { readSession } from "@/lib/security/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "cache-control": "private, no-store" };

export async function GET() {
  const session = await readSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  await boot();
  return NextResponse.json({
    csrf: session.csrf,
    initialState: { ...getBoardControlState(), tvVolume: getChaletVolume(), displayView: getDisplayView() },
    channels: publicChannels().filter(channel => channel.adapter === "hls" && channel.configured),
    initialHealth: healthSettings(),
    stories: listStories(20),
  }, { headers });
}
