import type { Metadata } from "next";
import { NewProject } from "@/components/brrrr/NewProject";

export const metadata: Metadata = { title: "Nyt projekt" };

export default function NewProjectPage({ searchParams }: { searchParams: { url?: string } }) {
  return <NewProject initialUrl={searchParams.url ?? ""} />;
}
