import { notFound } from "next/navigation";
import { fmtFloor } from "@/lib/brrrr/address";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ProjectApp } from "@/components/brrrr/ProjectApp";
import { enrich } from "@/lib/brrrr/compute";
import { newProject, type Listing, type Project } from "@/lib/brrrr/project";
import { homeTypeOf } from "@/lib/brrrr/sales";

export const dynamic = "force-dynamic";

/* Development only: the project page with a real listing, so the UI can be clicked through without signing in. Saving is refused (403). */
export default async function DevProject(props: { searchParams: Promise<{ zip?: string; trin?: string }> }) {
  const searchParams = await props.searchParams;
  if (process.env.NODE_ENV !== "development") notFound();
  const zip = searchParams.zip ?? "8000";
  const file = join(tmpdir(), `ni-preview-${zip}.json`);
  let p: Project | null = await readFile(file, "utf8").then((s) => JSON.parse(s)).catch(() => null);
  if (!p) {
    const r = await fetch(`https://api.boligsiden.dk/search/cases?zipCodes=${zip}&addressTypes=condo&per_page=50`).then((x) => x.json());
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = r.cases.find((x: any) => x.housingArea >= 55 && x.housingArea <= 95 && x.floorPlanImages?.length) ?? r.cases[0];
    const a = c.address;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const big = (i: any) => i?.imageSources?.slice().sort((x: any, y: any) => (y.size?.width ?? 0) - (x.size?.width ?? 0))[0]?.url;
    const listing: Listing = {
      url: `https://www.boligsiden.dk/adresse/${c.slugAddress}`, address: `${a.roadName} ${a.houseNumber}${a.letter ?? ""}${fmtFloor(a.floor, a.door)}, ${a.zipCode} ${a.cityName}`,
      zip: String(a.zipCode), city: a.cityName, price: c.priceCash, area: c.housingArea, rooms: c.numberOfRooms, yearBuilt: c.yearBuilt, type: homeTypeOf(c.addressType), rawType: c.addressType,
      lat: c.coordinates?.lat ?? null, lon: c.coordinates?.lon ?? null, images: (c.images ?? []).map(big).filter(Boolean).slice(0, 8), floorPlanImages: (c.floorPlanImages ?? []).map(big).filter(Boolean),
      monthlyExpense: c.monthlyExpense ?? null, energyLabel: c.energyLabel ?? null, bfe: null, daysOnMarket: c.daysOnMarket ?? null,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      priorSales: (a.registrations ?? []).filter((x: any) => x.type === "normal" && x.amount && x.date).map((x: any) => ({ date: x.date.slice(0, 10), price: x.amount, area: x.area ?? null })),
    };
    p = await enrich(newProject("dev", { id: "dev", name: "Forhåndsvisning" }, listing));
    await writeFile(file, JSON.stringify(p));
  }
  return <div className="min-h-screen bg-page"><ProjectApp initial={p} me="dev" overrides={{}} aiReady={false} initialStep={searchParams.trin} /></div>;
}
