import { NextRequest, NextResponse } from "next/server";
import { boot } from "@/lib/boot";
import { getDb } from "@/lib/database";
import { mobileChannelCondition, mobileSnapshot } from "@/lib/mobile-snapshot";
import { requireAdmin } from "@/lib/security/auth";
import { rateLimit } from "@/lib/security/rate-limit";
import { inspectCaptionCompatibility } from "@/lib/video/caption-compatibility.mjs";
import { probeCandidate, publicCatalogAsset } from "@/lib/video/catalog-probe.mjs";
import { storedDirect } from "@/lib/video/direct-catalog-state.mjs";
import { mobileCatalog, prepareCatalogChannel } from "@/lib/video/remote-catalog.mjs";
import { describePublicChannel, type ChannelDescriptorRow } from "@/lib/video/public-descriptor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "cache-control": "private, no-store" };

export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;
  await boot();
  const params = req.nextUrl.searchParams;
  if (params.has("catalog")) return NextResponse.json(
    mobileCatalog(getDb(), params.get("q"), params.get("country"), Number(params.get("page")), params.has("countries")),
    { headers },
  );
  return NextResponse.json(mobileSnapshot(), { headers });
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return auth.response;
  const data = await req.json().catch(() => null);
  const id = data?.id;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) {
    return NextResponse.json({ error: "Chaîne invalide." }, { status: 400, headers });
  }
  await boot();
  const db = getDb();
  if (data?.intent === "inspect-captions") {
    if (!rateLimit("mobile:captions:" + auth.username, 12, 60_000)) {
      return NextResponse.json({ status: "unverified" }, { status: 429, headers });
    }
    const row = db.prepare(`SELECT id, name, adapter, stream_ref, stream_referrer, catalog_source, tvg_id, is_default, status
      FROM tv_channels c WHERE id = ? AND ${mobileChannelCondition}`).get(id) as ChannelDescriptorRow | undefined;
    if (!row || row.adapter !== "hls") return NextResponse.json({ status: "unverified" }, { headers });
    const verified = storedDirect(db, row);
    const source = verified ? publicCatalogAsset(verified.url) : probeCandidate(row.stream_ref ?? "", row.stream_referrer);
    if (!source) return NextResponse.json({ status: "unverified" }, { headers });
    return NextResponse.json(await inspectCaptionCompatibility(source, verified?.origins ?? []), { headers });
  }
  const outcome = await prepareCatalogChannel(db, id);
  if (outcome !== "ready") {
    return NextResponse.json({ error: outcome === "busy" ? "Vérification en cours. Réessaie dans quelques secondes."
      : "Ce flux n’est pas disponible en direct. Essaie une autre version de la chaîne." },
    { status: outcome === "busy" ? 503 : 409, headers });
  }
  const row = db.prepare(`SELECT id, name, adapter, stream_ref, stream_referrer, catalog_source, tvg_id, is_default, status
    FROM tv_channels c WHERE id = ? AND ${mobileChannelCondition}`).get(id) as ChannelDescriptorRow | undefined;
  const channel = row && describePublicChannel(db, row);
  if (!channel?.directAvailable) return NextResponse.json({ error: "Le flux a changé. Réessaie." }, { status: 409, headers });
  return NextResponse.json({ channel }, { headers });
}
