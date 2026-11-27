import { redirect } from "next/navigation";

/** The map now lives under Find boliger; old links and bookmarks land there. */
export default function Moved() {
  redirect("/app/find");
}
