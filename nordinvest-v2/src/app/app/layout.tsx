import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { geist } from "@/components/home/fonts";
import { toolUser } from "@/lib/gate";
import { isBroker } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";
import { DEV_LOCAL, DEV_USER } from "@/lib/app/dev-local";
import { AstryxRoot, type Mode } from "@/components/app/AstryxRoot";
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
  const supabase = await createClient();
  const user = DEV_LOCAL ? (DEV_USER as unknown as User) : supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!user) {
    const path = (await headers()).get("x-ni-path") ?? "";
    redirect(`/auth/login?next=${encodeURIComponent(path.startsWith("/app") && !path.startsWith("//") ? path : "/app")}`);
  }
  if (!(await toolUser())) redirect(isBroker(user) ? "/maegler" : "/adgang?kilde=konto");
  const t = (await cookies()).get("ni_theme")?.value;
  const mode: Mode = t === "light" || t === "dark" ? t : "auto";
  return (
    <AstryxRoot mode={mode}>
      <div className={`${geist.variable} min-h-[100dvh] font-[family-name:var(--font-geist)] antialiased`}>{children}</div>
    </AstryxRoot>
  );
}
