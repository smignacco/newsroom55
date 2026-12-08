export const DOORBELL_WINDOW_MS = 30_000;

export function doorbellDeadline(lastTriggered: unknown, now: number): number | null {
  if (typeof lastTriggered !== "string") return null;
  const rungAt = Date.parse(lastTriggered);
  const until = rungAt + DOORBELL_WINDOW_MS;
  return Number.isFinite(rungAt) && rungAt <= now && until > now ? until : null;
}

export function previewSlot(channelIds: number[], audioId: number | null, focusId: number | null) {
  if (channelIds.length === 0) return -1;
  for (let i = channelIds.length - 1; i >= 0; i--) {
    if (channelIds[i] !== audioId && channelIds[i] !== focusId) return i;
  }
  for (let i = channelIds.length - 1; i >= 0; i--) {
    if (channelIds[i] !== focusId) return i;
  }
  return channelIds.length - 1;
}
