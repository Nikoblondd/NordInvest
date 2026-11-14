import { notFound } from "next/navigation";
import { AppShell } from "@/components/app/AppShell";
import { AstryxRoot } from "@/components/app/AstryxRoot";

/* Development only: the member shell around the preview pages, with a stand-in user. */
export default function DevLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <AstryxRoot mode="auto">
    <AppShell user={{ name: "Niko Blond", email: "dev@nordinvest.io", admin: true, tour: "done" }} props={[{ id: "dev", address: "Forhåndsvisning" }]} counts={{ projects: 3, fresh: 4 }}>
      {children}
    </AppShell>
    </AstryxRoot>
  );
}
