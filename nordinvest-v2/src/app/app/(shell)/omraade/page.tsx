import type { Metadata } from "next";
import { AreaPage } from "@/components/brrrr/AreaPage";

export const metadata: Metadata = { title: "Mit område" };

export default async function Page(props: { searchParams: Promise<{ zip?: string }> }) {
  const searchParams = await props.searchParams;
  return <AreaPage initialZip={/^\d{4}$/.test(searchParams.zip ?? "") ? searchParams.zip! : null} />;
}
