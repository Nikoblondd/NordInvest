// Smoke test of import → enrich, outside Next. Run with the server env loaded.
import { enrich } from "../src/lib/brrrr/compute";
import { newProject } from "../src/lib/brrrr/project";
import { homeTypeOf } from "../src/lib/brrrr/sales";

async function main() {
  const slug = process.argv[2] ?? "aalborggade-28-5-tv-8000-aarhus-c";
  const zip = slug.match(/-(\d{4})-/)![1];
  const r = await fetch(`https://api.boligsiden.dk/search/cases?zipCodes=${zip}&per_page=50`).then((x) => x.json());
  const c = r.cases.find((x: any) => x.slugAddress === slug || x.address?.slugAddress === slug);
  const a = c.address;
  const listing = { url: `https://www.boligsiden.dk/adresse/${slug}`, address: `${a.roadName} ${a.houseNumber}${a.letter ?? ""}${a.floor ? `, ${a.floor}.${a.door ? ` ${a.door}` : ""}` : ""}, ${a.zipCode} ${a.cityName}`, zip: String(a.zipCode), city: a.cityName,
    price: c.priceCash, area: c.housingArea, rooms: c.numberOfRooms, yearBuilt: c.yearBuilt, type: homeTypeOf(c.addressType), rawType: c.addressType, lat: c.coordinates.lat, lon: c.coordinates.lon,
    images: [], floorPlanImages: [], monthlyExpense: c.monthlyExpense, energyLabel: c.energyLabel, bfe: a.bfeNumbers?.[0] ?? null, daysOnMarket: c.daysOnMarket,
    priorSales: (a.registrations ?? []).filter((x: any) => x.type === "normal").map((x: any) => ({ date: x.date, price: x.amount, area: x.area })) };
  const p = await enrich(newProject("00000000-0000-0000-0000-000000000000", { id: "x", name: "Test" }, listing as any));
  const v = p.valuation!;
  console.log(listing.address, "pris", listing.price, "m2", listing.area);
  console.log("BBR", JSON.stringify(p.bbr));
  if (v.status === "ok") console.log("VÆRDI", v.value, "kr/m2", v.ppm, "sikkerhed", v.confidence, "n", v.nUsed, "kilder", v.sources, "anker", v.anchor, "\n", v.reasons.join(" | "), "\n", v.method.join(" | "));
  else console.log("INGEN VÆRDI", v.reasons);
  console.log("LEJE", p.rent, "\nUDGIFTER", p.assumptions.costs);
}
main();
