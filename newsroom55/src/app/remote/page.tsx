import { getDisplayView } from "@/lib/control/display-view";
import { redirect } from "next/navigation";
import Link from "next/link";
import { RemoteControl } from "@/components/remote/RemoteControl";
import { boot } from "@/lib/boot";
import { getChaletVolume } from "@/lib/control/chalet";
import { getBoardControlState } from "@/lib/control/state";
import { healthSettings } from "@/lib/health/service";
import { listStories } from "@/lib/news/aggregator";
import { publicChannels } from "@/lib/video/player";
import { readSession } from "@/lib/security/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function RemotePage() {
  await boot();
  const session = await readSession();
  if (!session) redirect("/admin/login?next=/remote");
  const channels = publicChannels().filter(
    (channel) => channel.adapter === "hls" && channel.configured,
  );
  return (
    <RemoteControl
      csrf={session.csrf}
      initialState={{ ...getBoardControlState(), tvVolume: getChaletVolume(), displayView: getDisplayView() }}
      channels={channels}
      initialHealth={healthSettings()}
      stories={listStories(20)}
      footer={<><Link href="/mobile">LiveGrid sur iPhone</Link><Link href="/">Voir le tableau</Link><Link href="/admin">Administration</Link></>}
    />
  );
}
