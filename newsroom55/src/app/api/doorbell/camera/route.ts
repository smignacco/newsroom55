import { NextRequest } from "next/server";
import { activeDoorbellDeadline, doorbellConfig, verifyDoorbellDisplay } from "@/lib/doorbell/server";
import { HomeAssistantClient } from "@/lib/home-assistant/client";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const headers = { "cache-control": "private, no-store", "cross-origin-resource-policy": "same-origin" };

export async function GET(req: NextRequest) {
  const config = doorbellConfig();
  if (!config) return new Response(null, { status: 404, headers });
  if (!verifyDoorbellDisplay(req)) return new Response(null, { status: 401, headers });

  const until = await activeDoorbellDeadline(config.automation).catch(() => null);
  const remaining = until === null ? 0 : until - Date.now();
  if (remaining <= 0) return new Response(null, { status: 404, headers });

  const abort = new AbortController();
  const warmup = setTimeout(() => abort.abort(), Math.min(6500, remaining));
  const signal = AbortSignal.any([req.signal, abort.signal, AbortSignal.timeout(remaining)]);
  let response: Response;
  try {
    response = await new HomeAssistantClient().openCameraMjpeg(config.camera, signal);
  } catch {
    return new Response(null, { status: 502, headers });
  } finally {
    clearTimeout(warmup);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (!response.ok || !response.body || !/^multipart\/x-mixed-replace\b/i.test(contentType) || !/\bboundary=/i.test(contentType)) {
    await response.body?.cancel().catch(() => undefined);
    return new Response(null, { status: 502, headers });
  }
  return new Response(response.body, { headers: { ...headers, "content-type": contentType } });
}
