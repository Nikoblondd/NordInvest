"use client";

import { ChevronDown } from "lucide-react";
import { Card } from "@astryxdesign/core/Card";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { HStack } from "@astryxdesign/core/HStack";
import { Banner } from "@astryxdesign/core/Banner";
import { clsx } from "@/lib/clsx";
import { NumberInput } from "@/components/ui/NumberInput";

/* Small shared parts for the project steps. */

export function Panel({ title, action, children, className, id, fold, meta, defaultOpen }: { title?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string; id?: string; fold?: boolean; meta?: React.ReactNode; defaultOpen?: boolean }) {
  // Folded: one row with the title and its key figure. The step shows the answer; the working is one click away.
  if (fold) return (
    <details id={id} open={defaultOpen} className={clsx("group border-b border-slate-200 last:border-b-0", className)}>
      <summary className="flex min-h-[56px] cursor-pointer list-none items-center gap-3 px-5 py-2 hover:bg-slate-50 sm:px-6 [&::-webkit-details-marker]:hidden">
        <h2 className="min-w-0 flex-1 truncate text-[15px] font-medium text-slate-900">{title}</h2>
        {meta && <span className="shrink-0 text-[14px] tabular-nums text-slate-500">{meta}</span>}
        <ChevronDown size={17} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="px-5 pb-6 pt-1 sm:px-6">
        {action && <div className="mb-3 flex flex-wrap justify-end gap-2">{action}</div>}
        {children}
      </div>
    </details>
  );
  return (
    <Card id={id} padding={0} elevation="low" className={className}>
      {title && (
        <HStack justify="between" vAlign="center" gap={3} paddingInline={6} paddingBlockStart={5}>
          <Heading level={4} accessibilityLevel={2}>{title}</Heading>
          {action}
        </HStack>
      )}
      <div className={clsx("px-5 pb-5 sm:px-6", title ? "pt-3" : "pt-5")}>{children}</div>
    </Card>
  );
}

/** A list of folded panels under one plain heading. */
export function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div>
      {title && <div className="mb-2.5"><Heading level={5} accessibilityLevel={2}>{title}</Heading></div>}
      <Card padding={0} elevation="low" className="overflow-hidden">{children}</Card>
    </div>
  );
}

/** Where a number comes from. Every figure on the page carries one. */
export function Source({ text }: { text: string }) {
  return <div className="mt-4"><Text type="supporting" as="p">Kilde: {text}</Text></div>;
}

export function Missing({ text }: { text: string }) {
  return <Banner status="warning" title={text} collapsible={false} />;
}

export function NumField({ label, value, onChange, suffix, step = 1, min = 0, hint, id }: { label: string; value: number; onChange: (n: number) => void; suffix?: string; step?: number; min?: number; hint?: string; id: string }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-[13px] font-medium text-slate-700">{label}</label>
      <div className="mt-1 flex h-11 items-center rounded-lg border border-slate-300 bg-white focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-100">
        <NumberInput id={id} decimals={step < 1 ? Math.max(1, (String(step).split(".")[1] ?? "").length) : Number.isInteger(value) ? 0 : 2} value={Number.isFinite(value) ? value : 0}
          onValueChange={(n) => onChange(n == null ? 0 : Math.max(min, n))}
          className="h-full min-w-0 flex-1 rounded-lg bg-transparent px-3 text-[15px] tabular-nums text-slate-900 outline-none" />
        {suffix && <span className="shrink-0 pr-3 text-[13px] text-slate-500">{suffix}</span>}
      </div>
      {hint && <p className="mt-1 text-[12px] text-slate-500">{hint}</p>}
    </div>
  );
}

/** A folded section: the title and one key figure, the details when opened. Keeps a step to one focus. */
export function Section({ title, meta, action, defaultOpen, children, id }: { title: string; meta?: React.ReactNode; action?: React.ReactNode; defaultOpen?: boolean; children: React.ReactNode; id?: string }) {
  return (
    <details id={id} open={defaultOpen} className="group rounded-2xl border border-slate-200 bg-white shadow-card">
      <summary className="flex min-h-[56px] cursor-pointer list-none items-center gap-3 px-5 py-2 sm:px-6 [&::-webkit-details-marker]:hidden">
        <h2 className="min-w-0 flex-1 truncate text-[16px] font-semibold text-slate-900">{title}</h2>
        {meta && <span className="shrink-0 text-[14px] tabular-nums text-slate-500">{meta}</span>}
        <ChevronDown size={17} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-slate-100 px-5 pb-5 pt-4 sm:px-6">
        {action && <div className="mb-3 flex flex-wrap justify-end gap-2">{action}</div>}
        {children}
      </div>
    </details>
  );
}
