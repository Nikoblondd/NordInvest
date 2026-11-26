import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/app/PageHeader";
import { PasswordForm } from "@/components/app/PasswordForm";
import { PartnerInvite } from "@/components/brrrr/PartnerInvite";
import { appUser } from "@/lib/app/data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Konto" };

export default async function AccountPage(props: { searchParams: Promise<{ skift?: string }> }) {
  const searchParams = await props.searchParams;
  const me = await appUser();
  if (!me) redirect("/auth/login?next=/app/konto");

  return (
    <div className="mx-auto max-w-[760px] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <PageHeader title="Konto" sub={me.user.email ?? undefined} />

      <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 card-highlight sm:p-5">
        <h2 className="text-[16px] font-semibold text-slate-900">Invitér din partner</h2>
        <p className="mb-4 mt-0.5 text-[14px] text-slate-500">Jeres partner får sin egen adgang og ser alle fælles projekter og prislisten. Private projekter forbliver private.</p>
        <PartnerInvite />
      </section>

      <section className="mt-4 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white card-highlight">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
          <div>
            <p className="text-[13px] text-slate-500">Navn</p>
            <p className="text-[16px] font-semibold">{me.name || "Ikke angivet"}</p>
          </div>
          <div className="text-right">
            <p className="text-[13px] text-slate-500">Telefon</p>
            <p className="text-[16px] font-semibold">{(me.profile?.phone as string | null) || "Ikke angivet"}</p>
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <p className="text-[16px] font-semibold">Adgangskode</p>
          <p className="mb-3 text-[14px] text-slate-500">Bruges, når du logger ind med e-mail.</p>
          <PasswordForm focus={searchParams.skift === "adgangskode"} />
        </div>
      </section>

      <form action="/auth/signout" method="post" className="mt-8 border-t border-slate-200 pt-6">
        <button className="min-h-[44px] text-[15px] font-medium text-rose-700 hover:text-rose-800">Log ud</button>
      </form>
    </div>
  );
}
