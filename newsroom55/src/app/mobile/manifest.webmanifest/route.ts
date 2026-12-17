import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json({
    name: "LiveGrid · Mobile", short_name: "LiveGrid", start_url: "/mobile", scope: "/",
    display: "standalone", background_color: "#0b1424", theme_color: "#0b1424",
    icons: [
      { src: "/livegrid-192.png", sizes: "192x192", type: "image/png" },
      { src: "/livegrid-512.png", sizes: "512x512", type: "image/png" },
    ],
  }, { headers: { "content-type": "application/manifest+json" } });
}
