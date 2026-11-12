import type { Metadata } from "next";
import { AreaPage } from "@/components/brrrr/AreaPage";

export const metadata: Metadata = { title: "Mit område" };

export default function Page({ searchParams }: { searchParams: { zip?: string } }) {
  return <AreaPage initialZip={/^\d{4}$/.test(searchParams.zip ?? "") ? searchParams.zip! : null} />;
}
