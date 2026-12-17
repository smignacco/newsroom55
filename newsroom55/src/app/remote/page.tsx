import { redirect } from "next/navigation";

// Existing bookmarks and installed shortcuts land directly on the same app's controls.
export default function RemotePage() {
  redirect("/mobile?vue=ecrans");
}
