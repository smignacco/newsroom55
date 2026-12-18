import { storedDirect } from "../src/lib/video/direct-catalog-state.mjs";
import Database from "better-sqlite3";
import { expect, it } from "vitest";
import { searchCatalog, mobileCatalog, readyCatalogChannel, prepareCatalogChannel } from "../src/lib/video/remote-catalog.mjs";

it("finds unenabled current catalogue channels without exposing URLs or returning retired/private sources", async () => {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE tv_channels (id, name, adapter, stream_ref, stream_referrer, group_title,
    catalog_source, tvg_id, enabled, status);
    CREATE TABLE iptv_playlists (name, playlist_key);
    CREATE TABLE settings (key PRIMARY KEY, value);
    INSERT INTO iptv_playlists VALUES ('Canada', 'ca.m3u');`);
  const add = db.prepare("INSERT INTO tv_channels VALUES (?, ?, 'hls', ?, NULL, 'Nouvelles', ?, NULL, 0, ?)");
  const newUrl = "https://public.channel.example.com/live.m3u8";
  add.run(1, "Unlisted Channel", newUrl, "iptv-org:ca.m3u", "catalogued-unverified");
  add.run(2, "Unlisted Retired", newUrl, "iptv-org:ca.m3u", "catalog-removed");
  add.run(3, "Unlisted Private", "https://127.0.0.1/live.m3u8", null, "waiting");
  add.run(4, "Unlisted Unsafe", "https://127.0.0.1/live.m3u8", "iptv-org:ca.m3u", "catalogued-unverified");
  const found = searchCatalog(db, "unlisted");
  expect(found.channels.map(({id, direct}: {id: number; direct: string}) => [id, direct])).toEqual([[1,"unverified"], [4,"unsupported"]]);
  expect(JSON.stringify(found)).not.toContain("m3u8");
  await expect(prepareCatalogChannel(db, 4)).resolves.toBe("unsupported");
  expect(readyCatalogChannel(db, 1)).toBe(false);
  db.prepare("INSERT INTO settings VALUES ('iptv_direct_1',?)").run(newUrl);
  expect(readyCatalogChannel(db, 1)).toBe(true);
  const updateApproval = db.prepare("UPDATE settings SET value = ? WHERE key = 'iptv_direct_1'");
  const row = { id: 1, stream_ref: newUrl, stream_referrer: null, catalog_source: "iptv-org:ca.m3u", adapter: "hls" };
  const origins = ["https://public.channel.example.com", "https://media.example.com"];
  updateApproval.run(JSON.stringify({ url: newUrl, origins }));
  expect(storedDirect(db, row)?.origins).toEqual(origins);
  updateApproval.run(JSON.stringify({ url: newUrl, origins: [...origins, "https://127.0.0.1"] }));
  expect(readyCatalogChannel(db, 1)).toBe(false);
  updateApproval.run(JSON.stringify({ url: newUrl, origins }));

  db.prepare("UPDATE tv_channels SET stream_ref = ? WHERE id = 1").run("https://public.channel.example.com/new.m3u8");
  expect(readyCatalogChannel(db, 1)).toBe(false);
  db.close();
});

it("verifies a new catalogue stream on demand without prior enablement, and reuses the result", async () => {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE tv_channels (id, name, adapter, stream_ref, stream_referrer, group_title,
    catalog_source, tvg_id, enabled, status);
    CREATE TABLE iptv_playlists (name, playlist_key);
    CREATE TABLE settings (key PRIMARY KEY, value);
    INSERT INTO tv_channels VALUES
    (5, 'LCN archive', 'hls', 'https://video.example.com/archive.m3u8', NULL, 'Nouvelles', 'iptv-org-ca', 'Archive.ca', 1, 'waiting'),
    (6, 'LCN', 'hls', 'https://video.example.com/live.m3u8', NULL, 'Nouvelles', 'iptv-org-ca', 'New.ca', 0, 'waiting'),
    (7, 'LCN autre version', 'hls', 'https://video.example.com/other.m3u8', NULL, 'Nouvelles', 'iptv-org-ca', 'Other.ca', 0, 'waiting');`);
  let checks = 0;
  const probe = async (url: URL) => {
    ++checks;
    if (url.pathname !== '/live.m3u8') throw new Error('Unavailable');
    return [url.origin];
  };
  expect(searchCatalog(db, "lcn").channels[0]).toMatchObject({ id: 6, direct: "unverified" });
  expect(await prepareCatalogChannel(db, 6, probe)).toBe("ready");
  expect(await prepareCatalogChannel(db, 6, probe)).toBe("ready");
  expect(readyCatalogChannel(db, 6)).toBe(true);
  expect(searchCatalog(db, "lcn").channels[0]).toMatchObject({ id: 6, direct: "ready" });
  expect(await prepareCatalogChannel(db, 7, probe)).toBe("unreachable");
  expect(await prepareCatalogChannel(db, 7, probe)).toBe("unreachable");
  expect(await prepareCatalogChannel(db, 8, probe)).toBe("missing");
  expect(readyCatalogChannel(db, 7)).toBe(false);
  expect(checks).toBe(2);
  db.close();
});

it("filters the mobile catalogue by region, paginates, and leaves the existing Remote unchanged", () => {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE tv_channels (id, name, adapter, stream_ref, stream_referrer, group_title,
    catalog_source, tvg_id, enabled, status);
    CREATE TABLE iptv_playlists (name, playlist_key);
    CREATE TABLE settings (key PRIMARY KEY, value);
    INSERT INTO iptv_playlists VALUES ('Canada', 'ca.m3u');
  `);
  const add = db.prepare("INSERT INTO tv_channels VALUES (?, ?, 'hls', 'https://media.example.com/live.m3u8', NULL, 'Nouvelles', ?, ?, 0, ?)");
  for (let i = 1; i <= 41; i += 1) add.run(i, `Actualités ${i}`, "iptv-org:ca.m3u", null, "waiting");
  add.run(42, "France 24", "iptv-org:fr_news.m3u", null, "waiting");
  add.run(43, "BBC", "iptv-org:int.m3u", "BBC.uk", "waiting");
  add.run(44, "Pays inconnu", "iptv-org:int.m3u", null, "waiting");
  add.run(45, "Retired", "iptv-org:us.m3u", null, "catalog-removed");
  const page = mobileCatalog(db, "", "CA", 0, true);
  expect(page.countries?.sort()).toEqual(["CA", "FR", "UK", "unknown"]);
  expect(page.channels).toHaveLength(40);
  expect(page.more).toBe(true);
  const second = mobileCatalog(db, "", "CA", 1);
  expect(second.channels).toHaveLength(1);
  expect(second.more).toBe(false);
  expect(page.channels.some((c: {id:number}) => c.id === second.channels[0].id)).toBe(false);
  expect(mobileCatalog(db, "France", "FR", 0).channels[0]).toMatchObject({ id: 42, country: "FR" });
  expect(mobileCatalog(db, "", "unknown", 0).channels.map((c: {id:number}) => c.id)).toEqual([44]);
  expect(JSON.stringify(page)).not.toContain(".m3u8");
  expect(searchCatalog(db, "France").channels[0]).not.toHaveProperty("country");
  db.close();
});
