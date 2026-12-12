import { NextResponse } from "next/server";
import { boot } from "@/lib/boot";
import { getChaletState } from "@/lib/control/chalet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  await boot();
  return NextResponse.json(getChaletState(), {headers: {"cache-control": "no-store"}});
}
