import { APP_NAME } from "@/lib/brand";
import { headers } from "next/headers";
import { DisplayViewShell } from "@/components/ski/DisplayViewShell";
import { getDisplayView } from "@/lib/control/display-view";
import { boot } from "@/lib/boot";
import { getChaletState } from "@/lib/control/chalet";
import { ChaletPlayer } from "./player";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = { title: `${APP_NAME} · Chalet` };

export default async function ChaletPage() {
  await boot();
  const mediaScope = (await headers()).get("x-newsroom-tv-media-scope")?.split(" ");
  return <DisplayViewShell initial={getDisplayView()} showFullscreen><ChaletPlayer initial={getChaletState()} mediaScope={mediaScope} /></DisplayViewShell>;
}
