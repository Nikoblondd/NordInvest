/*
 * Forhandlingshjælper: a first bid, the price to aim for, the price to walk away
 * at, and the arguments for a lower price. Pure and computed from what the
 * project already knows (market value from sales, the condition report, days
 * on market, the seller's own purchase), so every argument has a number and a
 * source. Nothing here calls a model.
 */
import type { ConditionItem } from "./renovation";

export type NegotiationInput = {
  price: number | null;
  /** Market value as it stands (from comparable sales). */
  value: { low: number; mid: number; high: number } | null;
  nSales: number | null;
  /** The highest price where the investor's own requirements still hold. */
  maxPrice: number | null;
  condition: ConditionItem[];
  daysOnMarket: number | null;
  priorSales: { date: string; price: number }[];
  energyLabel: string | null;
  /** The buyer's share of work the owners' association has already decided (from the papers). */
  associationShare?: number | null;
  /** The appraised value of this home (comparable sales minus what is particular to it). The target never exceeds it. */
  appraised?: number | null;
  today?: Date;
};

export type Argument = { id: string; title: string; text: string; amount: number | null };

export type Negotiation = {
  bid: number;
  target: number;
  walkAway: number | null;
  /** How far the first bid is below the asking price, in %. */
  bidPct: number;
  args: Argument[];
};

const down5k = (n: number) => Math.floor(n / 5000) * 5000;
const kr = (n: number) => `${Math.round(n).toLocaleString("da-DK")} kr`;
/** Computed amounts are estimates: round to 1.000 kr so they do not look more precise than they are. */
const ca = (n: number) => kr(Math.round(n / 1000) * 1000);

export function negotiate(i: NegotiationInput): Negotiation | null {
  if (!i.price || i.price <= 0) return null;
  const today = i.today ?? new Date();
  const args: Argument[] = [];

  // Damage the buyer pays to put right: K3 and K2 from the condition report.
  const damage = i.condition.filter((c) => c.included && (c.grade === "K3" || c.grade === "K2"));
  const damageCost = damage.reduce((s, c) => s + Math.max(0, c.cost), 0);
  const k3 = damage.filter((c) => c.grade === "K3").length, k2 = damage.length - k3;

  if (i.value && i.price > i.value.mid) {
    const over = i.price - i.value.mid;
    args.push({
      id: "marked", title: "Prisen er over markedsværdien", amount: over,
      text: `Udbudsprisen er ca. ${ca(over)} over markedsværdien${i.nSales ? `, regnet ud fra ${i.nSales} handler i området` : ""}. 8 ud af 10 lignende boliger er solgt mellem ${ca(i.value.low)} og ${ca(i.value.high)}.`,
    });
  }
  if (damage.length) {
    const parts = [k3 && `${k3} K3-${k3 === 1 ? "skade" : "skader"}`, k2 && `${k2} K2-${k2 === 1 ? "skade" : "skader"}`].filter(Boolean).join(" og ");
    args.push({
      id: "skader", title: "Skader i tilstandsrapporten", amount: damageCost > 0 ? damageCost : null,
      text: damageCost > 0
        ? `Tilstandsrapporten har ${parts}. At udbedre dem koster ca. ${ca(damageCost)}, som køber skal betale oven i prisen.`
        : `Tilstandsrapporten har ${parts}. Få et tilbud fra en håndværker, så I kan sætte beløb på dem.`,
    });
  }
  if (i.daysOnMarket != null && i.daysOnMarket >= 60) {
    args.push({
      id: "liggetid", title: "Lang liggetid", amount: null,
      text: `Boligen har været til salg i ${i.daysOnMarket} dage. Efter så lang tid er sælger typisk mere villig til at gå ned i pris.`,
    });
  }
  const recent = [...i.priorSales].filter((s) => s.price > 0).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (recent) {
    const years = (today.getTime() - new Date(recent.date).getTime()) / (365.25 * 86_400_000);
    if (years >= 0 && years <= 5 && i.price > recent.price * 1.15) {
      args.push({
        id: "koebt", title: "Sælgers egen købspris", amount: i.price - recent.price,
        text: `Sælger købte boligen i ${recent.date.slice(0, 4)} for ${kr(recent.price)}. Udbudsprisen er ${Math.round((i.price / recent.price - 1) * 100)} % højere.`,
      });
    }
  }
  if (i.energyLabel && /^[e-g]/i.test(i.energyLabel)) {
    args.push({
      id: "energi", title: `Energimærke ${i.energyLabel.toUpperCase()}`, amount: null,
      text: `Energimærke ${i.energyLabel.toUpperCase()} betyder høje varmeudgifter og krav om forbedringer, før en bank vil låne billigt. Det trækker prisen ned.`,
    });
  }

  if (i.associationShare && i.associationShare >= 5000) {
    args.push({
      id: "forening", title: "Vedtagne arbejder i foreningen", amount: i.associationShare,
      text: `Ejerforeningen har vedtaget arbejder, hvor lejlighedens andel er ca. ${ca(i.associationShare)}. Den regning overtager køber.`,
    });
  }

  // Target: the lower of what the market pays (minus damage the price ignores) and the investor's own limit.
  const marketTarget = i.value ? i.value.mid - (damageCost > 0 ? damageCost * 0.5 : 0) - (i.associationShare && i.associationShare >= 5000 ? i.associationShare : 0) : null;
  const candidates = [i.price, i.appraised ?? marketTarget, i.maxPrice].filter((x): x is number => x != null && x > 0);
  const target = down5k(Math.min(...candidates));
  // Room to come up: a longer time on market and more arguments justify a lower first bid.
  const margin = Math.min(0.08, 0.03 + (i.daysOnMarket != null && i.daysOnMarket >= 120 ? 0.03 : i.daysOnMarket != null && i.daysOnMarket >= 60 ? 0.015 : 0) + Math.min(args.length, 3) * 0.005);
  let bid = down5k(target * (1 - margin));
  if (i.value) bid = Math.max(bid, down5k(i.value.low * 0.9));
  bid = Math.min(bid, target);
  const walkAway = i.maxPrice != null ? down5k(Math.min(i.maxPrice, i.price)) : null;
  return { bid, target, walkAway, bidPct: Math.round((1 - bid / i.price) * 1000) / 10, args };
}
