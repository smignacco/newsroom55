import { APP_NAME } from "@/lib/brand";
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `Télécommande · ${APP_NAME}`,
    short_name: APP_NAME,
    description: "Télécommande du tableau de bord et des écrans synchronisés",
    start_url: "/remote",
    scope: "/",
    display: "standalone",
    background_color: "#0b1424",
    theme_color: "#0b1424",
    orientation: "portrait",
    icons: [
      {
        src: "/livegrid-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/livegrid-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
