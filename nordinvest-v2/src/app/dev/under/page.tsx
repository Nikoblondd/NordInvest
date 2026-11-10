import { notFound } from "next/navigation";
import { UnderValue } from "@/components/brrrr/UnderValue";

export const dynamic = "force-dynamic";

/* Development only: the under-value search without signing in. */
export default function DevUnder() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <div className="mx-auto min-h-screen max-w-[1400px] bg-[#f8fafc] p-4"><UnderValue /></div>;
}
