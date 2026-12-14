import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

const routes = new Map([
  ["/api/remote/bootstrap", ["GET"]],
  ["/api/auth/login", ["POST"]],
  ["/api/admin/control", ["GET", "PATCH"]],
  ["/api/admin/remote-catalog", ["GET"]],
  ["/api/admin/health", ["POST"]],
]);
const mime = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8", woff2: "font/woff2", woff: "font/woff" };
export function ingressPrefix(headers) {
  // Older Supervisors set X-Ingress-Path but may pass a client-supplied
  // X-Forwarded-Prefix. Prefer the old trusted value when it exists.
  const raw = headers["x-ingress-path"] ?? headers["x-forwarded-prefix"];
  return typeof raw === "string" && /^\/api\/hassio_ingress\/[A-Za-z0-9_-]+\/?$/.test(raw)
    ? raw.replace(/\/$/, "") : null;
}
export function supervisorPeer(address) {
  return address === "172.30.32.2" || address === "::ffff:172.30.32.2";
}
export function scopeSessionCookie(cookie, prefix, secure) {
  if (!cookie.startsWith("nr_session=")) return null;
  const scoped = cookie.replace(/;\s*Path=[^;]*/i, "") + "; Path=" + prefix + "/";
  return secure && !/;\s*Secure(?:;|$)/i.test(scoped) ? scoped + "; Secure" : scoped;
}
export function createIngressGateway({ directory, upstream = "http://127.0.0.1:3000", isTrusted = supervisorPeer }) {
  return createServer(async (req, res) => {
    const send = (status, body, type = "text/plain; charset=utf-8", cache = "no-store") => {
      res.writeHead(status, { "content-type": type, "cache-control": cache,
        "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "SAMEORIGIN" });
      res.end(body);
    };
    if (!isTrusted(req.socket.remoteAddress)) return send(403, "Forbidden");
    const prefix = ingressPrefix(req.headers);
    if (!prefix) return send(400, "Invalid ingress path");
    const url = new URL(req.url || "/", "http://ingress");
    const path = url.pathname;
    const method = req.method || "GET";
    if (path === "/" && method === "GET") {
      try {
        const html = await readFile(join(directory, "index.html"), "utf8");
        return send(200, html.replace("<head>", '<head><base href="' + prefix + '/">'), "text/html; charset=utf-8");
      } catch { return send(503, "Interface indisponible"); }
    }
    if (method === "GET" && /^\/assets\/[A-Za-z0-9_.-]+\.(js|css|woff2|woff)$/.test(path)) {
      try { return send(200, await readFile(join(directory, path.slice(1))), mime[path.split(".").at(-1)], "private, max-age=31536000, immutable"); }
      catch { return send(404, "Not found"); }
    }
    if (!routes.get(path)?.includes(method)) return send(404, "Not found");
    try {
      const headers = {};
      const cookie = (req.headers.cookie || "").split(";").map(part => part.trim()).find(part => part.startsWith("nr_session="));
      if (cookie) headers.cookie = cookie;
      if (req.headers["x-csrf-token"]) headers["x-csrf-token"] = req.headers["x-csrf-token"];
      if (req.headers["content-type"]) headers["content-type"] = req.headers["content-type"];
      let body;
      if (method !== "GET") {
        const chunks = []; let size = 0;
        for await (const chunk of req) {
          size += chunk.length;
          if (size > 64 * 1024) return send(413, "Payload too large");
          chunks.push(chunk);
        }
        body = Buffer.concat(chunks);
      }
      const reply = await fetch(upstream + path + url.search, { method, headers, body, redirect: "manual", signal: AbortSignal.timeout(60000) });
      const cookies = reply.headers.getSetCookie().map(c => scopeSessionCookie(c, prefix, req.headers["x-forwarded-proto"] === "https")).filter(Boolean);
      if (cookies.length) res.setHeader("set-cookie", cookies);
      return send(reply.status, Buffer.from(await reply.arrayBuffer()), reply.headers.get("content-type") || "application/json");
    } catch { return send(502, JSON.stringify({ error: "Newsroom55 ne répond pas." }), "application/json"); }
  });
}
