import { NextRequest, NextResponse } from "next/server";
import { boot } from "@/lib/boot";
import { getDb } from "@/lib/database";
import { requireAdmin } from "@/lib/security/auth";
import { searchCatalog } from "@/lib/video/remote-catalog.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;
  await boot();
  return NextResponse.json(searchCatalog(getDb(), req.nextUrl.searchParams.get("q")), {
    headers: { "cache-control": "no-store" },
  });
}
