import { DisplayViewShell } from "@/components/ski/DisplayViewShell";
import { getDisplayView } from "@/lib/control/display-view";
import { boot } from "@/lib/boot";
import { getChaletState } from "@/lib/control/chalet";
import { ChaletPlayer } from "./player";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = { title: "Newsroom55 | Chalet" };

export default async function ChaletPage() {
  await boot();
  return <DisplayViewShell initial={getDisplayView()} showFullscreen><ChaletPlayer initial={getChaletState()} /></DisplayViewShell>;
}
