import { APP_NAME } from "@/lib/brand";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: `Télécommande · ${APP_NAME}`,
};

export default function RemoteLayout({ children }: { children: React.ReactNode }) {
  return children;
}
