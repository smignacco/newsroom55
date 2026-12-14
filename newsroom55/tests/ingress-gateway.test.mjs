import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, writeFile, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createIngressGateway, ingressPrefix, supervisorPeer, scopeSessionCookie } from "../ingress-gateway.mjs";

const prefix = "/api/hassio_ingress/test_token";
test("only the Supervisor peer and valid prefix are accepted", () => {
  assert.equal(supervisorPeer("172.30.32.2"), true);
  assert.equal(supervisorPeer("::ffff:172.30.32.2"), true);
  assert.equal(supervisorPeer("127.0.0.1"), false);
  assert.equal(ingressPrefix({"x-ingress-path":prefix,"x-forwarded-prefix":"/evil"}), prefix);
  assert.equal(ingressPrefix({"x-forwarded-prefix":prefix+"/"}), prefix);
  assert.equal(ingressPrefix({"x-ingress-path":"/evil"}), null);
  assert.equal(scopeSessionCookie("nr_session=abc; Path=/; HttpOnly; SameSite=Strict",prefix,true), "nr_session=abc; HttpOnly; SameSite=Strict; Path="+prefix+"/; Secure");
  assert.equal(scopeSessionCookie("other=abc",prefix,false), null);
});
async function listen(server) {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return "http://127.0.0.1:" + server.address().port;
}
test("serves nested assets and proxies only remote APIs without forwarding HA cookies", async () => {
  const directory = await mkdtemp(join(tmpdir(),"nr-ingress-"));
  await mkdir(join(directory,"assets"));
  await writeFile(join(directory,"index.html"),"<html><head></head></html>");
  await writeFile(join(directory,"assets","remote.js"),"export {};");
  const upstream = createServer((req,res) => {
    assert.equal(req.headers.cookie,"nr_session=abc");
    assert.equal(req.headers["x-csrf-token"],"csrf");
    res.writeHead(200, {"content-type":"application/json","set-cookie":"nr_session=new; Path=/; HttpOnly; SameSite=Strict"});
    res.end(JSON.stringify({url:req.url,method:req.method}));
  });
  let gateway;
  let blocked;
  try {
    const address = await listen(upstream);
    gateway = createIngressGateway({directory, upstream:address,isTrusted:()=>true});
    const url = await listen(gateway);
    const headers = {"x-ingress-path":prefix};
    assert.equal((await fetch(url)).status,400);
    assert.match(await (await fetch(url,{headers})).text(), /<base href="\/api\/hassio_ingress\/test_token\/"/);
    assert.equal((await fetch(url+"/assets/remote.js",{headers})).status,200);
    assert.equal((await fetch(url+"/api/admin/settings",{headers})).status,404);
    assert.equal((await fetch(url+"/api/admin/health",{headers})).status,404);
    const reply = await fetch(url+"/api/admin/control",{method:"PATCH",headers:{...headers,cookie:"ha_session=private; nr_session=abc","x-csrf-token":"csrf","content-type":"application/json"},body:"{}"});
    assert.equal(reply.status,200);
    assert.deepEqual(await reply.json(),{url:"/api/admin/control",method:"PATCH"});
    assert.match(reply.headers.get("set-cookie"),/Path=\/api\/hassio_ingress\/test_token\//);
    blocked = createIngressGateway({directory,upstream:address});
    assert.equal((await fetch(await listen(blocked),{headers})).status,403);
  } finally {
    for (const server of [gateway,upstream,blocked]) if(server) await new Promise(resolve=>server.close(resolve));
    await rm(directory,{recursive:true,force:true});
  }
});
