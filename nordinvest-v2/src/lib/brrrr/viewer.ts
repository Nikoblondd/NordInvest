import { appUser } from "@/lib/app/data";
import { hasToolAccess } from "@/lib/access";
import type { Viewer } from "./store";

/** The signed-in member as a project viewer, or null. */
export async function viewer(): Promise<Viewer | null> {
  const me = await appUser();
  if (!me || !hasToolAccess(me.user)) return null;
  return { id: me.user.id, name: me.name || me.user.email || "Medlem", member: true };
}
