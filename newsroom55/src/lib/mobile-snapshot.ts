import { getSetting } from "@/lib/database";
import { getDisplayView } from "@/lib/control/display-view";
import { getChaletVolume } from "@/lib/control/chalet";
import { getBoardControlState } from "@/lib/control/state";
import { healthSettings } from "@/lib/health/service";
import { listStories } from "@/lib/news/aggregator";
import { canPinPublishedStory } from "@/lib/news/timeline";
import { publicChannels } from "@/lib/video/player";
import { activeCatalogCondition } from "@/lib/video/remote-catalog.mjs";

export function mobileSnapshot() {
  const now = Date.now();
  const priority = listStories(48).find(s => s.priority !== "NORMAL" && canPinPublishedStory(s.published_at, now)) ?? null;
  const stories = listStories(48, null, "chronological");
  const channels = publicChannels().filter(c => c.adapter === "hls" && c.configured);
  return {
    stories, priority, now, channels,
    timezone: getSetting("timezone", "America/Montreal"),
    initialState: { ...getBoardControlState(), tvVolume: getChaletVolume(), displayView: getDisplayView() },
    initialHealth: healthSettings(),
  };
}
export type MobileSnapshot = ReturnType<typeof mobileSnapshot>;

/** Shared exact predicate; mobile does not enable an entry or change board state. */
export const mobileChannelCondition = activeCatalogCondition;
