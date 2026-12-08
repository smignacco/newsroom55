import { NextRequest, NextResponse } from "next/server";
import { DOORBELL_COOKIE, acceptDisplayKey, activeDoorbellDeadline, doorbellConfig, verifyDoorbellDisplay } from "@/lib/doorbell/server";
import { rateLimit } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "cache-control": "private, no-store" };

export async function POST(req: NextRequest) {
  if (!doorbellConfig()) return new Response(null, { status: 404, headers });
  let origin: URL;
  try {
    origin = new URL(req.headers.get("origin") ?? "");
  } catch {
    return new Response(null, { status: 403, headers });
  }
  const fetchSite = req.headers.get("sec-fetch-site");
  if (!["http:", "https:"].includes(origin.protocol) ||
      origin.host !== (req.headers.get("host") ?? req.nextUrl.host) ||
      (fetchSite !== null && fetchSite !== "same-origin")) {
    return new Response(null, { status: 403, headers });
  }
  if (!rateLimit("doorbell-pair", 12, 60_000)) return new Response(null, { status: 429, headers });
  const token = acceptDisplayKey(req.headers.get("x-doorbell-display-key"));
  if (!token) return new Response(null, { status: 401, headers });
  const response = NextResponse.json({ paired: true }, { headers });
  response.cookies.set(DOORBELL_COOKIE, token, {
    httpOnly: true,
    secure: origin.protocol === "https:",
    sameSite: "strict",
    path: "/api/doorbell",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}

export async function GET(req: NextRequest) {
  const config = doorbellConfig();
  if (!config) return new Response(null, { status: 404, headers });
  if (!verifyDoorbellDisplay(req)) return new Response(null, { status: 401, headers });
  const until = await activeDoorbellDeadline(config.automation).catch(() => null);
  return NextResponse.json({ until, remainingMs: until === null ? 0 : Math.max(0, until - Date.now()) }, { headers });
}
