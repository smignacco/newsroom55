import { NextResponse } from "next/server";
import { boot } from "@/lib/boot";
import { getPublicChaletDesk } from "@/lib/chalet-public";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  await boot();
  return NextResponse.json(getPublicChaletDesk(), {headers: {"cache-control":"private, max-age=15"}});
}
