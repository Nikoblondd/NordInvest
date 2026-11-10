import { redirect } from "next/navigation";

/* The map was taken out of the app (Nov 2026): old links land on the overview. */
export default function MapPage() {
  redirect("/app");
}
