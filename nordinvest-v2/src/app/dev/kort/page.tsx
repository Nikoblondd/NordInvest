import { notFound } from "next/navigation";
import { PlanMap } from "@/components/brrrr/PlanMap";

export const dynamic = "force-dynamic";

/* Development only: the planning map without signing in. */
export default function DevMap() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <div className="min-h-screen bg-[#f8fafc] p-4"><PlanMap center={[56.1650, 10.2030]} /></div>;
}
