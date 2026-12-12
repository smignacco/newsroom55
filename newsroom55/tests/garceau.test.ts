import { describe, expect, it, vi } from "vitest";
import { GARCEAU_CAMERAS, GARCEAU_CONDITIONS, parseGarceauReport } from "@/lib/ski/garceau-report";

const fixture = `
<p class="conditions-ski-date fade-in">Samedi 12 d&eacute;cembre 2026</p>
<ul class="conditions-ski-grid">
<li class="conditions-ski-cell"><span class="conditions-ski-cell-text"><strong class="conditions-ski-value">12/37</strong><span class="conditions-ski-label">Pistes ouvertes</span></span></li>
<li class="conditions-ski-cell conditions-ski-cell--meteo"><span class="conditions-ski-cell-text"><strong class="conditions-ski-value">&minus;8&deg;C</strong><span class="conditions-ski-label">Nuageux</span></span></li>
</ul>
<dl class="conditions-ski-details-list"><div class="conditions-ski-detail"><dt class="conditions-ski-detail-label">Horaire</dt><dd class="conditions-ski-detail-value"><span>Ouvert</span></dd></div></dl>`;

describe("Ski Garceau", () => {
  it("reads the source date and nested conditions without rendering third-party HTML", () => {
    expect(parseGarceauReport(fixture)).toEqual({date:"Samedi 12 décembre 2026",
      metrics:[{label:"Pistes ouvertes",value:"12/37"},{label:"Nuageux",value:"−8°C"}],
      details:[{label:"Horaire",value:"Ouvert"}]});
    expect(parseGarceauReport("<!doctype html><p>bad upstream response</p>")).toBeNull();
  });

  it("shares one fetch across concurrent screens and avoids refetching while fresh", async () => {
    vi.resetModules();
    const fetcher = vi.fn(async () => new Response(fixture,{headers:{"content-type":"text/html"}}));
    vi.stubGlobal("fetch",fetcher);
    try {
      const {getGarceauConditions} = await import("@/lib/ski/garceau-service");
      const reports = await Promise.all([getGarceauConditions(),getGarceauConditions(),getGarceauConditions()]);
      expect(reports).toEqual([reports[0],reports[0],reports[0]]);
      expect(reports[0].report?.metrics[0].value).toBe("12/37");
      await getGarceauConditions();
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(fetcher).toHaveBeenCalledWith(GARCEAU_CONDITIONS,expect.objectContaining({redirect:"error"}));
    } finally { vi.unstubAllGlobals(); }
  });

  it("uses only the three official embeds", () => {
    expect(GARCEAU_CAMERAS.map(c => new URL(c.url).searchParams.get("alias"))).toEqual(["toprtsp","arbre","martin"]);
    expect(GARCEAU_CAMERAS.every(c => new URL(c.url).origin === "https://g1.ipcamlive.com")).toBe(true);
    for (const camera of GARCEAU_CAMERAS) {
      const params = new URL(camera.url).searchParams;
      expect(params.get("autoplay")).toBe("1");
      expect(params.get("mute")).toBe("1");
    }
  });
});
