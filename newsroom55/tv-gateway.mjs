import { createServer } from "node:http";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; worker-src 'self' blob:; img-src 'self' data: https://ipcamlive.com https://*.ipcamlive.com; object-src 'none'; frame-src https://g1.ipcamlive.com; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};

export function destination(requestTarget) {
  if (!requestTarget?.startsWith("/") || requestTarget.startsWith("//")) return null;
  let target;
  try { target = new URL(requestTarget, "http://gateway.invalid"); } catch { return null; }
  if (target.origin !== "http://gateway.invalid") return null;
  const path = target.pathname;
  if ((path === "/" || path === "/chalet" || path === "/chalet/") && !target.search) return "/chalet";
  if (/^\/_next\/static\/[A-Za-z0-9_.~/-]+$/.test(path) && !target.search) return path;
  if ((path === "/favicon.png" || path === "/apple-touch-icon.png" || path === "/cisco-logo.png" || path === "/ski-garceau.png") && !target.search) return path;
  if (/^\/api\/video\/channels\/[1-9][0-9]*$/.test(path) && !target.search) return path;
  if ((path === "/api/chalet/public" || path === "/api/display/view" || path === "/api/ski/garceau") && !target.search) return path;
  if (path === "/api/chalet/state" && !target.search) return path;
  if (path === "/api/video/proxy") {
    const token = target.searchParams.get("token");
    if ([...target.searchParams.keys()].length === 1 && token && /^[A-Za-z0-9_.~-]{1,12000}$/.test(token)) {
      return `${path}?token=${encodeURIComponent(token)}`;
    }
  }
  return null;
}

export function makeGateway(upstream) {
  return createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, {...HEADERS, "content-type":"text/plain; charset=utf-8", "cache-control":"no-store"});
      res.end(body);
    };
    if (req.method !== "GET" && req.method !== "HEAD") return send(405, "Method not allowed");
    if (req.url === "/healthz") return send(200, "OK");
    const path = destination(req.url);
    if (!path) return send(404, "Not found");
    const controller = new AbortController();
    const abort = () => controller.abort();
    res.once("close", abort);
    const timer = setTimeout(abort, 30_000);
    try {
      const target = new URL(path, upstream);
      const range = req.headers.range;
      const upstreamReply = await fetch(target, {
        method: req.method, redirect: "manual", signal: controller.signal,
        headers: range && /^bytes=[0-9]*-[0-9]*$/.test(range) ? {range} : {},
      });
      if (upstreamReply.status >= 300 && upstreamReply.status < 400) {
        await upstreamReply.body?.cancel();
        return send(502, "Unexpected upstream redirect");
      }
      const headers = {...HEADERS};
      for (const header of ["content-type", "content-range", "accept-ranges", "cache-control"]) {
        const value = upstreamReply.headers.get(header);
        if (value) headers[header] = value;
      }
      if (path.startsWith("/api/video/proxy?") && /html|javascript|svg|xml/i.test(headers["content-type"] ?? "")) {
        await upstreamReply.body?.cancel();
        return send(502, "Unexpected media type");
      }
      res.writeHead(upstreamReply.status, headers);
      if (!upstreamReply.body) return res.end();
      await pipeline(Readable.fromWeb(upstreamReply.body), res);
    } catch {
      if (!res.headersSent && !res.destroyed) send(502, "Newsroom55 is unavailable");
      else if (!res.destroyed) res.destroy();
    } finally {
      clearTimeout(timer);
      res.off("close", abort);
    }
  });
}
