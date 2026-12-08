import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { HomeAssistantClient, homeAssistantConfigured } from "@/lib/home-assistant/client";
import { doorbellDeadline } from "./window";

export const DOORBELL_COOKIE = "nr_doorbell_display";

function displayKey() {
  const key = process.env.DOORBELL_DISPLAY_KEY?.trim() ?? "";
  return /^[a-f0-9]{64}$/.test(key) ? key : null;
}

export function doorbellConfig() {
  const camera = process.env.DOORBELL_CAMERA_ENTITY?.trim() ?? "";
  const automation = process.env.DOORBELL_AUTOMATION_ENTITY?.trim() ?? "";
  return displayKey() && homeAssistantConfigured() && /^camera\.[a-z0-9_]+$/.test(camera) &&
    /^automation\.[a-z0-9_]+$/.test(automation) ? { camera, automation } : null;
}

function cookieValue(key: string) {
  return createHmac("sha256", key).update("newsroom55-doorbell-display-v1").digest("hex");
}

function equalHex(actual: unknown, expected: string) {
  return typeof actual === "string" && /^[a-f0-9]{64}$/.test(actual) &&
    timingSafeEqual(Buffer.from(actual, "hex"), Buffer.from(expected, "hex"));
}

export function acceptDisplayKey(candidate: unknown) {
  const key = displayKey();
  return key && equalHex(candidate, key) ? cookieValue(key) : null;
}

export function verifyDoorbellDisplay(req: NextRequest) {
  const key = displayKey();
  return Boolean(key && equalHex(req.cookies.get(DOORBELL_COOKIE)?.value, cookieValue(key)));
}

let stateCache: { entity: string; expires: number; value: Promise<unknown> } | undefined;
export async function activeDoorbellDeadline(automation: string) {
  const now = Date.now();
  if (!stateCache || stateCache.entity !== automation || stateCache.expires <= now) {
    stateCache = {
      entity: automation,
      expires: now + 950,
      value: new HomeAssistantClient({timeoutMs: 2400}).getState(automation)
        .then((state) => state.state === "on" ? state.attributes.last_triggered : null)
        .catch(() => null),
    };
  }
  return doorbellDeadline(await stateCache.value, Date.now());
}
