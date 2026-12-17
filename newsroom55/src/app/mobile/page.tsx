import { redirect } from "next/navigation";
import { boot } from "@/lib/boot";
import { readSession } from "@/lib/security/auth";
import { mobileSnapshot } from "@/lib/mobile-snapshot";
import { MobileNewsroom } from "@/components/mobile/MobileNewsroom";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const metadata = {
  title: "LiveGrid · iPhone",
  manifest: "/mobile/manifest.webmanifest",
};

export default async function MobilePage() {
  const session = await readSession();
  if (!session) redirect("/admin/login?next=/mobile");
  await boot();
  return <MobileNewsroom csrf={session.csrf} initial={mobileSnapshot()} />;
}
