import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { viewer } from "@/lib/brrrr/viewer";
import { readPrices } from "@/lib/brrrr/store";
import { PriceListEditor } from "@/components/brrrr/PriceListEditor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Prisliste" };

export default async function PricesPage() {
  const v = await viewer();
  if (!v) redirect("/auth/login?next=/app/prisliste");
  const prices = await readPrices();
  return <PriceListEditor initial={prices.overrides} updatedBy={prices.updatedBy} updatedAt={prices.updatedAt} />;
}
