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

export default async function MobilePage({ searchParams }: { searchParams: Promise<{ vue?: string; prototype?: string }> }) {
  const { vue, prototype } = await searchParams;
  const screens = vue === "ecrans";
  const briefingPreview = !screens && prototype === "bulletin";
  const session = await readSession();
  if (!session) redirect(screens ? "/admin/login?next=/remote" : briefingPreview
    ? "/admin/login?next=%2Fmobile%3Fprototype%3Dbulletin" : "/admin/login?next=/mobile");
  await boot();
  return <MobileNewsroom csrf={session.csrf} initial={mobileSnapshot()} initialView={screens ? "screens" : briefingPreview ? "news" : "live"} briefingPreview={briefingPreview} />;
}
