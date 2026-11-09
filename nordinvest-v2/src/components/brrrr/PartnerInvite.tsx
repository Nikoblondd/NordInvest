"use client";

import { useState } from "react";
import { Copy, Loader2, Send } from "lucide-react";
import { btn, input } from "@/components/app/ui";
import { clsx } from "@/lib/clsx";

export function PartnerInvite() {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string; link?: string } | null>(null);

  const send = async () => {
    setBusy(true); setRes(null);
    const r = await fetch("/api/app/partner", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, name }) }).catch(() => null);
    const j = (await r?.json().catch(() => null)) as { ok?: boolean; sent?: boolean; link?: string; error?: string } | null;
    setBusy(false);
    if (!j?.ok) return setRes({ ok: false, text: j?.error ?? "Invitationen kunne ikke sendes." });
    setRes(j.sent
      ? { ok: true, text: `Invitationen er sendt til ${email}.`, link: j.link }
      : { ok: false, text: "Adgangen er oprettet, men mailen kunne ikke sendes (mailnøglen mangler på serveren). Send linket herunder selv.", link: j.link });
  };

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label htmlFor="pn" className="text-[13px] font-medium text-slate-700">Navn</label><input id="pn" value={name} onChange={(e) => setName(e.target.value)} className={clsx(input, "mt-1")} autoComplete="off" /></div>
        <div><label htmlFor="pe" className="text-[13px] font-medium text-slate-700">E-mail</label><input id="pe" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={clsx(input, "mt-1")} autoComplete="off" /></div>
      </div>
      <button type="button" onClick={send} disabled={busy || !email} className={clsx(btn.primary, "mt-3")}>{busy ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />} Send invitation</button>
      {res && (
        <div role="status" className={clsx("mt-3 rounded-lg px-3 py-2.5 text-[14px]", res.ok ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900")}>
          <p>{res.text}</p>
          {res.link && (
            <div className="mt-2 flex min-w-0 items-center gap-2">
              <code className="min-w-0 flex-1 truncate rounded bg-white/70 px-2 py-1 text-[12px]">{res.link}</code>
              <button type="button" onClick={() => navigator.clipboard?.writeText(res.link!)} className={btn.ghost}><Copy size={14} /> Kopiér</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
