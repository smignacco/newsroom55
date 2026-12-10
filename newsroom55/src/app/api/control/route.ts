import { NextResponse } from "next/server";
import { boot } from "@/lib/boot";
import { getBoardControlState } from "@/lib/control/state";

import { synchronizeHomeAssistantMute } from "@/lib/control/home-assistant-mute";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  await boot();
  await synchronizeHomeAssistantMute();
  return NextResponse.json(getBoardControlState(), {
    headers: { "cache-control": "no-store" },
  });
}
