"use client";

import { useEffect } from "react";
import { Lock, X } from "lucide-react";

/*
 * NordInvest is private: everything past the public pages needs an account
 * an admin has opened. This dialog replaces the old upgrade prompt and only
 * points to the access request.
 */
export type UpgradeReason = "report" | "excel" | "flip_excel" | "deals" | "map" | "filters" | "alerts";

export function UpgradeDialog({ reason, onClose }: { reason: UpgradeReason | null; onClose: () => void }) {
  useEffect(() => {
    if (!reason) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [reason, onClose]);
  if (!reason) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-blue-50 text-blue-600"><Lock className="h-5 w-5" /></span>
          <button onClick={onClose} aria-label="Luk" className="text-slate-400 hover:text-slate-700"><X className="h-5 w-5" /></button>
        </div>
        <h2 className="mt-4 text-lg font-semibold text-slate-900">Kun for medlemmer</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600">NordInvest er et lukket værktøj. Send en anmodning, så vender vi tilbage, hvis der er plads.</p>
        <a href="/adgang" className="mt-5 block rounded-xl bg-blue-600 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-blue-700">Anmod om adgang</a>
      </div>
    </div>
  );
}
