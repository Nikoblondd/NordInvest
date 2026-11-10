import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { geist } from "@/components/home/fonts";
import { toolUser } from "@/lib/gate";
import { isBroker } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";
import { DEV_LOCAL, DEV_USER } from "@/lib/app/dev-local";
import type { User } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { default: "NordInvest", template: "%s · NordInvest" },
  robots: { index: false, follow: false },
};

/*
 * Everything under /app is the product. Checked on the server for every
 * request: signed in, and a member (or admin). Nothing here is public.
 */
export default async function AppGate({ children }: { children: React.ReactNode }) {
  const supabase = createClient();
  const user = DEV_LOCAL ? (DEV_USER as unknown as User) : supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) {
    const path = headers().get("x-ni-path") ?? "";
    redirect(`/auth/login?next=${encodeURIComponent(path.startsWith("/app") && !path.startsWith("//") ? path : "/app")}`);
  }
  if (!(await toolUser())) redirect(isBroker(user) ? "/maegler" : "/adgang?kilde=konto");
  return <div className={`${geist.variable} min-h-[100dvh] bg-slate-50 font-[family-name:var(--font-geist)] text-slate-900 antialiased`}>{children}</div>;
}
