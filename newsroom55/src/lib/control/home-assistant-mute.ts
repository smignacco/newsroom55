import { getDb, getSetting, setSetting } from "@/lib/database";
import { HomeAssistantClient, homeAssistantConfigured } from "@/lib/home-assistant/client";

export const MUTE_TOGGLE_REVISION = "board_mute_toggle_revision";

export function reconcileMuteCounter(entity: string, value: string) {
  if (!/^counter\.[a-z0-9_]+$/.test(entity) || !/^\d+$/.test(value)) return;
  const count = Number(value);
  if (!Number.isSafeInteger(count)) return;

  const database = getDb();
  database.transaction(() => {
    const watermarkKey = `board_mute_counter:${entity}`;
    const old = getSetting(watermarkKey, "");
    if (old === value) return;
    setSetting(watermarkKey, value);
    if (!old || count <= Number(old)) return;
    const delta = count - Number(old);
    const rev = Number(getSetting(MUTE_TOGGLE_REVISION, "0"));
    setSetting(MUTE_TOGGLE_REVISION, String(rev + delta));
    database.prepare(`UPDATE board_control SET
      muted = CASE WHEN ? = 1 THEN 1 - muted ELSE muted END,
      revision = revision + 1, updated_at = ? WHERE id = 1`)
      .run(delta % 2, new Date().toISOString());
  })();
}

let nextPoll = 0;
let pending: Promise<void> | undefined;

export async function synchronizeHomeAssistantMute() {
  const entity = process.env.HA_BOARD_MUTE_COUNTER?.trim() ?? "";
  if (!/^counter\.[a-z0-9_]+$/.test(entity) || !homeAssistantConfigured()) return;
  if (pending) return pending;
  if (Date.now() < nextPoll) return;
  pending = Promise.resolve().then(async () => {
    const current = await new HomeAssistantClient({ timeoutMs: 1800 }).getState(entity);
    reconcileMuteCounter(entity, current.state);
  }).catch(() => {
    // Home Assistant being unavailable must not interrupt the board.
  }).finally(() => {
    nextPoll = Date.now() + 900;
    pending = undefined;
  });
  return pending;
}
