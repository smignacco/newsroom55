import { storedDirect } from "../src/lib/video/direct-catalog-state.mjs";
import Database from "better-sqlite3";
import { expect, it } from "vitest";
import { searchCatalog, readyCatalogChannel, prepareCatalogChannel } from "../src/lib/video/remote-catalog.mjs";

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
  await expect(prepareCatalogChannel(db, 4)).resolves.toBe(false);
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
