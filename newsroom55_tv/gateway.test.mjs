import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { destination, makeGateway } from "./gateway.mjs";

test("route allowlist excludes Home Assistant, camera, private dashboard and controls", () => {
  for (const p of ["/admin", "/remote", "/api/doorbell", "/api/doorbell/camera", "/api/control", "/api/board", "/api/health", "/api/giverny/summary", "/api/pulse", "/api/auth/login", "/_next/image", "//server.local/api/video/channels/1", "/_next/static/../../api/doorbell", "/api/video/proxy?token=a&url=http://local", "/api/video/channels/1?url=local"]) assert.equal(destination(p), null, p);
  assert.equal(destination("/"), "/chalet");
  assert.equal(destination("/api/chalet/state"), "/api/chalet/state");
  assert.equal(destination("/_next/static/chunks/main.js"), "/_next/static/chunks/main.js");
  assert.equal(destination("/api/video/channels/1"), "/api/video/channels/1");
  assert.equal(destination("/api/video/proxy?token=abc.def"), "/api/video/proxy?token=abc.def");
});

test("gateway serves the TV view and refuses private or write requests before upstream", async (t) => {
  const seen = [];
  const source = createServer((req, res) => {
    seen.push({url:req.url,cookie:req.headers.cookie});
    if (req.url.includes("redirect")) {
      res.writeHead(302,{location:"/api/doorbell/camera"});
      return res.end();
    }
    res.writeHead(200,{"content-type":req.url === "/chalet" ? "text/html" : "application/vnd.apple.mpegurl", "set-cookie":"test=never"});
    res.end(req.url === "/chalet" ? "<h1>CHALET</h1>" : "#EXTM3U");
  }).listen(0, "127.0.0.1");
  await once(source,"listening");
  t.after(() => source.close());
  const gate = makeGateway(`http://127.0.0.1:${source.address().port}`).listen(0,"127.0.0.1");
  await once(gate,"listening");
  t.after(() => gate.close());
  const url = `http://127.0.0.1:${gate.address().port}`;
  const page = await fetch(url,{headers:{cookie:"private=never"}});
  assert.equal(page.status,200);
  assert.equal(page.headers.get("set-cookie"),null);
  assert.match(await page.text(),/CHALET/);
  assert.equal((await fetch(url+"/api/doorbell/camera")).status,404);
  assert.equal((await fetch(url+"/api/video/channels/1",{method:"POST"})).status,405);
  assert.equal((await fetch(url+"/api/chalet/state",{method:"PATCH"})).status,405);
  assert.equal(await (await fetch(url+"/api/video/proxy?token=abc.def")).text(),"#EXTM3U");
  assert.equal((await fetch(url+"/api/video/proxy?token=redirect")).status,502);
  assert.deepEqual(seen, ["/chalet","/api/video/proxy?token=abc.def","/api/video/proxy?token=redirect"].map(url=>({url,cookie:undefined})));
});
