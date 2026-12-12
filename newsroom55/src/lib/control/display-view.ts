import { getSetting, setSetting } from "@/lib/database";

export type DisplayView = "newsroom" | "ski-garceau";
const KEY = "shared_display_view";

export function getDisplayView(): DisplayView {
  return getSetting(KEY, "newsroom") === "ski-garceau" ? "ski-garceau" : "newsroom";
}

export function setDisplayView(view: DisplayView) {
  setSetting(KEY, view);
  return getDisplayView();
}
