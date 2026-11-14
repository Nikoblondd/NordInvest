"use client";

import { useEffect } from "react";
import { Dialog as AxDialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Card as AxCard } from "@astryxdesign/core/Card";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { Switch } from "@astryxdesign/core/Switch";
import { Banner } from "@astryxdesign/core/Banner";
import { Heading } from "@astryxdesign/core/Heading";
import { HStack } from "@astryxdesign/core/HStack";
import { Divider } from "@astryxdesign/core/Divider";
import { X } from "lucide-react";
import { clsx } from "@/lib/clsx";

/*
 * The app's small UI kit, so every page is built from the same parts: buttons,
 * a dialog that is a centred card on desktop and a bottom sheet on phones,
 * a segmented switch, cards and empty states.
 */

export const btn = {
  primary: "inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-4 text-[14px] font-semibold text-white transition-colors hover:bg-blue-700 active:translate-y-px disabled:opacity-50",
  secondary: "inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-[14px] font-semibold text-slate-800 transition-colors hover:border-slate-300 hover:bg-slate-50 active:translate-y-px disabled:opacity-50",
  ghost: "inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg px-3 text-[14px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50",
  danger: "inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg px-3.5 text-[14px] font-semibold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-50",
  dark: "inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-[14px] font-semibold text-white transition-colors hover:bg-slate-800 active:translate-y-px disabled:opacity-50",
};

export const input = "h-11 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-3 text-[15px] text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-100";
export const label = "text-[13px] font-medium text-slate-700";

export function Dialog({ open, onClose, title, sub, children, footer, wide, error }: {
  open: boolean; onClose: () => void; title: string; sub?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean;
  /** Shown right under the title, so it is seen however far the form is scrolled. */
  error?: string | null;
}) {
  return (
    <AxDialog isOpen={open} onOpenChange={(o) => { if (!o) onClose(); }} width={wide ? 720 : 520} maxHeight="92dvh" purpose="form" padding={0}>
      <DialogHeader title={title} subtitle={sub} onOpenChange={(o) => { if (!o) onClose(); }} />
      {error && <Banner status="error" title={error} container="section" collapsible={false} />}
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 px-5 py-3 pb-[max(12px,env(safe-area-inset-bottom))]">{footer}</div>}
    </AxDialog>
  );
}

export function Segmented<T extends string>({ value, onChange, options, size = "md", label: aria }: { value: T; onChange: (v: T) => void; options: { id: T; label: React.ReactNode }[]; size?: "sm" | "md"; label: string }) {
  // Plain text labels use the Astryx control; labels with an icon or a count keep the hand-built one.
  if (options.every((o) => typeof o.label === "string")) return (
    <SegmentedControl label={aria} value={value} onChange={(v) => onChange(v as T)} size={size}>
      {options.map((o) => <SegmentedControlItem key={o.id} value={o.id} label={o.label as string} />)}
    </SegmentedControl>
  );
  return (
    <div role="radiogroup" aria-label={aria} className="inline-flex max-w-full overflow-x-auto rounded-lg bg-slate-100 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)}
          className={clsx("flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3 font-semibold transition-colors", size === "sm" ? "h-8 text-[13px]" : "h-9 text-[14px]", value === o.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Card({ title, action, children, className, pad = true, id }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; pad?: boolean; id?: string }) {
  return (
    <AxCard id={id} padding={0} className={className}>
      {title && (
        <HStack justify="between" vAlign="center" gap={3} paddingInline={5} paddingBlock={3}>
          <Heading level={4} accessibilityLevel={2}>{title}</Heading>
          {action}
        </HStack>
      )}
      {title && <Divider />}
      <div className={pad ? "p-5" : ""}>{children}</div>
    </AxCard>
  );
}

export function Empty({ icon, title, text, action }: { icon?: React.ReactNode; title: string; text?: string; action?: React.ReactNode }) {
  return <EmptyState icon={icon} title={title} description={text} actions={action} headingLevel={3} />;
}

export function Toggle({ on, onChange, label: aria, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <Switch label={aria} isLabelHidden value={on} onChange={(v) => onChange(v)} isDisabled={disabled} />;
}

export function Toast({ text, onClose, tone = "ok", action }: { text: string; onClose: () => void; tone?: "ok" | "bad"; action?: React.ReactNode }) {
  useEffect(() => { const t = setTimeout(onClose, 5000); return () => clearTimeout(t); }, [onClose, text]);
  return (
    <div role="status" className="fixed inset-x-0 bottom-[76px] z-[850] flex justify-center px-4 lg:bottom-6">
      <div className={clsx("flex max-w-[520px] items-center gap-3 rounded-xl px-4 py-3 text-[14px] font-medium text-white shadow-xl", tone === "bad" ? "bg-rose-700" : "bg-slate-900")}>
        <span className="min-w-0 flex-1">{text}</span>{action}
        <button type="button" onClick={onClose} aria-label="Luk" className="-mr-1 flex h-8 w-8 items-center justify-center rounded-md text-white/60 hover:text-white"><X size={15} /></button>
      </div>
    </div>
  );
}
