import { createClient } from "@/lib/supabase/server";
import { DEV_LOCAL, DEV_USER } from "./dev-local";
import type { User } from "@supabase/supabase-js";
import { hasBrokerAccess, isAdmin } from "@/lib/access";

/* Server-side data for the app pages. RLS keeps every query to the member's own rows. */

export async function appUser() {
  if (DEV_LOCAL) {
    const user = DEV_USER as unknown as User;
    return { supabase: null as unknown as NonNullable<ReturnType<typeof createClient>>, user, profile: null, name: "Test Medlem", firstName: "Test", admin: true, broker: true, onboarded: true, tour: "done" as string | null };
  }
  const supabase = await createClient();
  if (!supabase) return null;
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, phone, email, subscription_tier, subscription_status, stripe_customer_id")
    .eq("id", user.id)
    .single();
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name = (profile?.full_name as string | null) || (meta.full_name as string | undefined) || "";
  return {
    supabase,
    user,
    profile,
    name,
    firstName: name.split(" ")[0] || "",
    admin: isAdmin(user),
    broker: hasBrokerAccess(user),
    onboarded: !!meta.onboarded || !!profile?.phone,
    tour: (meta.tour as string | undefined) ?? null,
  };
}
