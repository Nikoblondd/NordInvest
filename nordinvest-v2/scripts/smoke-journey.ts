// The whole journey outside the browser: link → value → plan → renovation → rent → BRRRR → verdict.
import { enrich } from "../src/lib/brrrr/compute";
import { newProject, type Project } from "../src/lib/brrrr/project";
import { homeTypeOf } from "../src/lib/brrrr/sales";
import { derive } from "../src/lib/brrrr/model";
import { priceList, suggest } from "../src/lib/brrrr/renovation";
import { mergeRooms, innerWalls, type Plan } from "../src/lib/brrrr/floorplan";

async function main() {
  const zip = process.argv[2] ?? "8000";
  const r = await fetch(`https://api.boligsiden.dk/search/cases?zipCodes=${zip}&per_page=50&addressTypes=condo`).then((x) => x.json());
  const c = r.cases.find((x: any) => x.housingArea >= 55 && x.housingArea <= 90 && x.floorPlanImages?.length) ?? r.cases[0];
  const a = c.address;
  const listing = { url: null, address: `${a.roadName} ${a.houseNumber}${a.letter ?? ""}${a.floor ? `, ${a.floor}.${a.door ? ` ${a.door}` : ""}` : ""}, ${a.zipCode} ${a.cityName}`, zip: String(a.zipCode), city: a.cityName,
    price: c.priceCash, area: c.housingArea, rooms: c.numberOfRooms, yearBuilt: c.yearBuilt, type: homeTypeOf(c.addressType), rawType: c.addressType, lat: c.coordinates.lat, lon: c.coordinates.lon,
    images: [], floorPlanImages: [], monthlyExpense: c.monthlyExpense, energyLabel: c.energyLabel, bfe: null, daysOnMarket: c.daysOnMarket,
    priorSales: (a.registrations ?? []).filter((x: any) => x.type === "normal").map((x: any) => ({ date: x.date, price: x.amount, area: x.area })) };
  let p: Project = await enrich(newProject("00000000-0000-0000-0000-000000000000", { id: "x", name: "Test" }, listing as any));
  const prices = priceList();
  console.log("BOLIG", listing.address, listing.price, listing.area, "m²", "byggeår", p.bbr?.yearBuilt, "boliger", p.bbr?.unitsInProperty);
  const s = (n: number) => Math.round(n).toLocaleString("da-DK");
  // A plan scaled to the area: stue 5x4.4, køkken 3x3, bad 2x2.4, værelse 3.5x3.4, gang
  const W = Math.sqrt((listing.area * 0.92) / 63.6);
  const R = (x: number, y: number, w: number, h: number) => ({ x: x * W, y: y * W, w: w * W, h: h * W });
  const before: Plan = { source: "tegnet", openings: [], bearing: {}, rooms: [
    { id: "s", name: "Stue", kind: "stue", rects: [R(0, 0, 5, 4.4)] },
    { id: "k", name: "Køkken", kind: "koekken", rects: [R(5, 0, 3, 4.4)] },
    { id: "v", name: "Værelse", kind: "vaerelse", rects: [R(0, 4.4, 3.5, 3.4)] },
    { id: "g", name: "Gang", kind: "gang", rects: [R(3.5, 4.4, 2.1, 3.4)] },
    { id: "b", name: "Bad", kind: "bad", rects: [R(5.6, 4.4, 2.4, 3.4)] },
  ] };
  p = { ...p, condition: "slidt", plan: { ...p.plan, before } };
  let d = derive(p, prices);
  console.log("VÆRDI som den står", d.value && [s(d.value.asIs.low), s(d.value.asIs.mid), s(d.value.asIs.high)], "fuld", d.value && s(d.value.full.mid));
  const sug = suggest({ plan: before, prices, ppmAt: d.ppmAt!, condition: p.condition, yearBuilt: p.bbr?.yearBuilt, floors: p.bbr?.floors, isFlat: true, energyLabel: listing.energyLabel, rooms: listing.rooms });
  for (const x of sug) console.log(" FORSLAG", x.verdict.padEnd(9), x.title, "| koster", s(x.cost.mid), "| løft", s(x.value.low), "-", s(x.value.high), "| flag", x.flags.length);
  const wall = innerWalls(before).find((w) => w.rooms.includes("s") && w.rooms.includes("k"))!;
  const after = mergeRooms(before, "s", "k", "alrum");
  p = { ...p, plan: { ...p.plan, before: { ...before, bearing: { [wall.key]: "måske" } }, after },
    selection: { rooms: { s: ["koekken", "gulvslib", "maling"], b: ["bad"], v: ["maling", "gulvslib"] }, home: {}, bearingRemoved: [wall.key], movedKitchen: false, movedBath: false },
    conditionReport: { fileName: "t", uploadedAt: "", warnings: [], items: [{ id: "1", grade: "K2", text: "Utæt tagrende", cost: 15000, included: true }] } };
  d = derive(p, prices);
  console.log("BUDGET", s(d.renovation)); for (const l of d.lines) console.log("  ", l.label, s(l.amount), l.mandatory ? "PÅKRÆVET" : "");
  console.log("VÆRDI EFTER", d.value && [s(d.value.after.low), s(d.value.after.mid), s(d.value.after.high)]);
  console.log("LEJE", d.rent.ruling.title, "|", d.rent.after, "| brugt", d.rent.used, d.rent.usedSource);
  if (d.result) {
    const R2 = d.result;
    console.log("KØB egen betaling", s(R2.buy.cashNeeded), "| top", s(R2.peakCash), "| alt i alt", s(R2.allIn), "| nyt lån", s(R2.refi.loan), "| cash out", s(R2.refi.cashOut), "| tilbage", s(R2.cashLeft));
    console.log("MD cash flow før afdrag", s(R2.monthly.cashflowExPrincipal), "efter", s(R2.monthly.cashflow), "stress", s(R2.stress.cashflow), "CoC", R2.cocPct?.toFixed(1));
    for (const row of d.projection) console.log(" ", row.year, "år værdi", s(row.value), "friværdi", s(row.equity), "gevinst real", s(row.realGain));
  }
  console.log("KONKLUSION", d.verdict?.title, "|", d.verdict?.reasons.join(" "));
  console.log("MANGLER", d.missing);
}
main();
