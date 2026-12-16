import { BOARD_HEADLINE_LIMIT, listStories, sourceHealth } from "@/lib/news/aggregator";
import { marketStatusPayload } from "@/lib/markets/service";
import { publicChannels } from "@/lib/video/player";
import { clampBoardVolume, DEFAULT_BOARD_VOLUME } from "@/lib/control/volume";
import { getSetting } from "@/lib/database";
import { pulseEnabled } from "@/lib/health/service";
import { canPinPublishedStory } from "@/lib/news/timeline";
import { roomOsConfigured } from "@/lib/roomos/client";
import { givernyBoardLayout } from "@/lib/giverny/settings";

export async function getBoardSnapshot() {
  const timezone = getSetting("timezone", "America/Montreal");
  const headlines = listStories(BOARD_HEADLINE_LIMIT, null, "chronological");
  const now = Date.now();
  const alert = listStories().find(story =>
    story.priority !== "NORMAL" && canPinPublishedStory(story.published_at, now)
  ) ?? null;
  const stories = alert && !headlines.some(story => story.id === alert.id) ? [...headlines, alert] : headlines;
  const newsHealth = sourceHealth();
  const markets = marketStatusPayload();
  const channels = publicChannels();
  return {
    stories,
    headlines,
    alert,
    newsHealth,
    markets,
    channels,
    video: {
      state: "waiting" as const,
      message: "Authorized IPTV source not connected",
    },
    personalPulse: {
      enabled: pulseEnabled(),
    },
    giverny: givernyBoardLayout(),
    appearance: {
      layout: getSetting("layout", "broadcast-classic"),
      textScale: Number(getSetting("text_scale", "100")),
      tickerSpeed: Number(getSetting("ticker_speed", "42")),
      animations: getSetting("animations", "full"),
      sound: getSetting("sound", "muted"),
      boardVolume: clampBoardVolume(
        getSetting("board_volume", String(DEFAULT_BOARD_VOLUME)),
      ),
      roomOsAudio: roomOsConfigured(),
      timezone,
      newsRefreshIntervalSec: Number(getSetting("news_interval_sec", "180")),
    },
    serverTime: new Date().toISOString(),
  };
}

export type BoardSnapshot = Awaited<ReturnType<typeof getBoardSnapshot>>;
