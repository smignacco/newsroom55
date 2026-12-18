import type { PublicChannel } from "./player";

export const FAVORITES_KEY = "livegrid-mobile-favorites-v1";

// Persist only the channel identity. Playback still checks current permissions
// and the current source through the existing authenticated video endpoint.
export function restoreFavorites(raw: string | null): PublicChannel[] | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return null;
    const seen = new Set<number>();
    return value.flatMap((item: unknown) => {
      if (!item || typeof item !== "object" || !("id" in item) || !("name" in item)) return [];
      const { id, name } = item;
      if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1 || seen.has(id)
        || typeof name !== "string" || !name.trim()) return [];
      seen.add(id);
      return [{ id, name, adapter: "hls" as const, directAvailable: true, configured: true, isDefault: false, status: "" }];
    });
  } catch { return null; }
}

export function encodeFavorites(channels: PublicChannel[]) {
  return JSON.stringify(channels.map(({ id, name }) => ({ id, name })));
}
