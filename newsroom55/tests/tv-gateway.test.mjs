import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import { destination, makeGateway } from "../tv-gateway.mjs";

test("route allowlist excludes Home Assistant, camera, private dashboard and controls", () => {
  for (const p of ["/admin", "/remote", "/api/doorbell", "/api/doorbell/camera", "/api/control", "/api/board", "/api/health", "/api/giverny/summary", "/api/pulse", "/api/auth/login", "/_next/image", "//server.local/api/video/channels/1", "/_next/static/../../api/doorbell", "/api/video/proxy?token=a&url=http://local", "/api/video/channels/1?url=local"]) assert.equal(destination(p), null, p);
  assert.equal(destination("/"), "/chalet");
  assert.equal(destination("/api/chalet/state"), "/api/chalet/state");
  assert.equal(destination("/ski-garceau.png"), "/ski-garceau.png");
  assert.equal(destination("/ski-garceau.png?url=example.com"), null);
  assert.equal(destination("/unrelated.png"), null);
  for (const p of ["/api/chalet/public", "/api/display/view", "/api/ski/garceau"]) {
    assert.equal(destination(p), p);
    assert.equal(destination(p+"?url=example"),null);
  }
  assert.equal(destination("/_next/static/chunks/main.js"), "/_next/static/chunks/main.js");
  assert.equal(destination("/api/video/channels/1"), "/api/video/channels/1");
  assert.equal(destination("/api/video/channels/1?prefer=direct"), null);
  assert.equal(destination("/api/video/channels/1?prefer=direct&x=1"), null);
  assert.equal(destination("/api/video/channels/1?prefer=anything"), null);
  assert.equal(destination("/api/video/proxy?token=abc.def"), null);
});

test("gateway serves the TV view and refuses private or write requests before upstream", async (t) => {
  const seen = [];
  const source = createServer((req, res) => {
    seen.push({url:req.url,cookie:req.headers.cookie});
    if (req.url === "/api/chalet/state") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({mediaOrigins: ["https://test-feed.example.com", "https://item.invalid; script-src *"]}));
    }
    if (req.url === "/chalet") assert.match(req.headers["x-newsroom-tv-media-scope"], /https:\/\/test-feed\.example\.com/);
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
  assert.equal(await (await fetch(url+"/healthz")).text(), "OK");
  const page = await fetch(url,{headers:{cookie:"private=never"}});
  assert.equal(page.status,200);
  assert.match(page.headers.get("content-security-policy"), /connect-src 'self' https:\/\/rcavlive\.akamaized\.net /);
  assert.doesNotMatch(page.headers.get("content-security-policy"), /\$\{mediaOrigins\}/);
  assert.doesNotMatch(page.headers.get("content-security-policy"), /connect-src[^;]* https:;/);
  assert.equal(page.headers.get("set-cookie"),null);
  assert.match(page.headers.get("content-security-policy"), /https:\/\/test-feed\.example\.com/);
  assert.doesNotMatch(page.headers.get("content-security-policy"), /item\.invalid/);
  assert.match(await page.text(),/CHALET/);
  assert.equal((await fetch(url+"/api/doorbell/camera")).status,404);
  assert.equal((await fetch(url+"/api/video/channels/1",{method:"POST"})).status,405);
  assert.equal((await fetch(url+"/api/chalet/state",{method:"PATCH"})).status,405);
  assert.equal((await fetch(url+"/api/display/view",{method:"PATCH"})).status,405);
  assert.equal((await fetch(url+"/api/admin/control",{method:"PATCH"})).status,405);
  assert.match(page.headers.get("content-security-policy") ?? "", /frame-src https:\/\/g1\.ipcamlive\.com;/);
  assert.equal((await fetch(url+"/api/video/proxy?token=abc.def")).status,404);
  assert.equal((await fetch(url+"/api/video/channels/1")).status,200);
  assert.deepEqual(seen, ["/api/chalet/state","/chalet","/api/video/channels/1"].map(url=>({url,cookie:undefined})));
});

test("production preload keeps both listeners in the same Node process", async (t) => {
  const { spawn } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const reserve = async () => {
    const s = createServer().listen(0, "0.0.0.0");
    await once(s, "listening");
    return s;
  };
  const [a, b] = await Promise.all([reserve(), reserve()]);
  const main = a.address().port;
  const tv = b.address().port;
  await Promise.all([a,b].map(s => new Promise(resolve => s.close(resolve))));
  const preload = fileURLToPath(new URL("../tv-listener.mjs", import.meta.url));
  const child = spawn(process.execPath, ["--import", preload, "--input-type=module", "--eval",
    'import { createServer } from "node:http"; createServer((req,res) => res.end(String(process.pid))).listen(Number(process.env.PORT), "127.0.0.1", () => console.log("MAIN_READY"));'
  ], {env:{...process.env, PORT:String(main), NEWSROOM_TV_PORT:String(tv)}, stdio:["ignore","pipe","pipe"]});
  t.after(() => child.kill());
  let logs = "";
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Listeners did not start: " + logs)), 5000);
    child.on("error", (error) => { clearTimeout(timeout); reject(error); });
    child.stdout.on("data", (data) => {
      logs += data;
      if (logs.includes("MAIN_READY") && logs.includes("Vue télé en lecture seule")) {
        clearTimeout(timeout);
        resolve();
      }
    });
    child.stderr.on("data", (data) => { logs += data; });
    child.on("exit", () => { clearTimeout(timeout); reject(new Error("App exited: " + logs)); });
  });
  assert.equal(await (await fetch(`http://127.0.0.1:${main}/`)).text(), String(child.pid));
  assert.equal(await (await fetch(`http://127.0.0.1:${tv}/chalet`)).text(), String(child.pid));
  assert.equal((await fetch(`http://127.0.0.1:${tv}/remote`)).status, 404);
});
