export const GARCEAU_CONDITIONS = "https://skigarceau.com/conditions-de-ski-et-carte-des-pistes/";
export const GARCEAU_WEBCAMS = "https://skigarceau.com/#nos-webcams";
// The provider defaults to click-to-play. Ask its official player to start
// muted so browsers can allow autoplay even without a local user gesture.
export const GARCEAU_CAMERAS = [
  {name:"Sommet", alias:"toprtsp", url:"https://g1.ipcamlive.com/player/player.php?alias=toprtsp&autoplay=1&mute=1"},
  {name:"Base 1", alias:"arbre", url:"https://g1.ipcamlive.com/player/player.php?alias=arbre&autoplay=1&mute=1"},
  {name:"Base 2", alias:"martin", url:"https://g1.ipcamlive.com/player/player.php?alias=martin&autoplay=1&mute=1"},
] as const;

export function garceauSnapshotUrl(alias: (typeof GARCEAU_CAMERAS)[number]["alias"], now: number) {
  const url = new URL("https://ipcamlive.com/player/snapshot.php");
  url.searchParams.set("alias", alias);
  url.searchParams.set("v", String(Math.floor(now / 120_000)));
  return url.toString();
}

export type GarceauMetric = { label: string; value: string };
export type GarceauReport = { date: string; metrics: GarceauMetric[]; details: GarceauMetric[] };
const entities: Record<string, string> = {amp:"&", quot:'"', apos:"'", nbsp:" ", minus:"−", deg:"°", ndash:"–", mdash:"—", rsquo:"’", eacute:"é", egrave:"è", agrave:"à", ecirc:"ê", ocirc:"ô", ccedil:"ç"};

function plain(s: string) {
  return s.replace(/<[^>]+>/g, " ")
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (_, raw: string) => {
      const key = raw.toLowerCase();
      if (!key.startsWith("#")) return entities[key] ?? "";
      const n = key.startsWith("#x") ? parseInt(key.slice(2), 16) : Number(key.slice(1));
      return n > 0 && n < 0x110000 && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
    })
    .replace(/\s+/g, " ").trim().slice(0, 180);
}

function chunks(html: string, tag: string, className: string) {
  const rx = new RegExp("<" + tag + "\\b[^>]*\\bclass\\s*=\\s*([\"'])(?:[^\"']*\\s)?" +
    className + "(?=\\s|[\"'])[^\"']*\\1[^>]*>([\\s\\S]*?)<\\/" + tag + ">", "gi");
  return [...html.matchAll(rx)].map((m) => m[2]);
}

export function parseGarceauReport(html: string): GarceauReport | null {
  const date = plain(chunks(html, "p", "conditions-ski-date")[0] ?? "");
  const datum = (h: string, ltag: string, vtag: string, prefix: string) => ({
    label: plain(chunks(h, ltag, prefix+"-label")[0] ?? ""),
    value: plain(chunks(h, vtag, prefix+"-value")[0] ?? ""),
  });
  const metrics = chunks(html, "li", "conditions-ski-cell")
    .map(h => datum(h, "span", "strong", "conditions-ski"))
    .filter(x => x.label && x.value).slice(0, 8);
  const detailList = chunks(html, "dl", "conditions-ski-details-list")[0] ?? "";
  const details = chunks(detailList, "div", "conditions-ski-detail")
    .map(h => datum(h, "dt", "dd", "conditions-ski-detail"))
    .filter(x => x.label && x.value).slice(0, 8);
  return date && metrics.length >= 2 ? {date, metrics, details} : null;
}
