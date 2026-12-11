// Allow time for buffering and devices decoding several live streams at once.
export const HLS_STARTUP_TIMEOUT_MS = 30_000;
export const HLS_STALL_TIMEOUT_MS = 25_000;
export const HLS_HEALTH_CHECK_MS = 2_000;

export function hlsReconnectDelay(failures: number, channelId: number) {
  // Retry indefinitely, but cap the rate and stagger tiles on shared outages.
  return Math.min(60_000, 1_000 * 2 ** Math.min(Math.max(failures - 1, 0), 6))
    + (channelId % 11) * 137;
}

export function trackHlsProgress(initialTime: number, now: number) {
  let observedTime = initialTime;
  let lastProgressAt = now;
  let hasPlayed = false;
  return (currentTime: number, now: number, visible: boolean) => {
    const advanced = Number.isFinite(currentTime) && Math.abs(currentTime - observedTime) >= 0.1;
    if (advanced || !visible) lastProgressAt = now;
    if (advanced) {
      observedTime = currentTime;
      hasPlayed = true;
    }
    return {
      advanced,
      expired: visible && now - lastProgressAt >=
        (hasPlayed ? HLS_STALL_TIMEOUT_MS : HLS_STARTUP_TIMEOUT_MS),
    };
  };
}
