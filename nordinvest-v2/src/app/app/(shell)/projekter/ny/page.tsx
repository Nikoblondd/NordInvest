import type { Metadata } from "next";
import { NewProject } from "@/components/brrrr/NewProject";

export const metadata: Metadata = { title: "Nyt projekt" };

export default async function NewProjectPage(props: { searchParams: Promise<{ url?: string }> }) {
  const searchParams = await props.searchParams;
  return <NewProject initialUrl={searchParams.url ?? ""} />;
}
