import { NextResponse } from "next/server";
import { boot } from "@/lib/boot";
import { getDisplayView } from "@/lib/control/display-view";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  await boot();
  return NextResponse.json({ displayView: getDisplayView() }, {headers: {"Cache-Control": "no-store"}});
}
