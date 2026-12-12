import { NextResponse } from "next/server";
import { boot } from "@/lib/boot";
import { getDisplayView } from "@/lib/control/display-view";
import { getGarceauConditions } from "@/lib/ski/garceau-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  await boot();
  if (getDisplayView() !== "ski-garceau") return NextResponse.json({report:null}, {status:404});
  return NextResponse.json(await getGarceauConditions(), {headers: {"Cache-Control":"private, max-age=30"}});
}
