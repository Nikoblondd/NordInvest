/*
 * A project is one home you are looking at. It holds everything the flow
 * produces, from the listing to the conclusion, as one JSON document. The
 * document lives in the private Storage bucket; only the server reads it.
 */
import { drawingFloors, drawingFor } from "./plan-floors";
import type { MarketSnapshot } from "./market";
import type { Plan } from "./floorplan";
import type { Condition, ConditionItem, Selection } from "./renovation";
import type { HomeType, Valuation } from "./valuation";
import type { RentRuling } from "./rent-rules";
import { EMPTY_SELECTION } from "./renovation";

export type Listing = {
  url: string | null;
  address: string;
  zip: string;
  city: string;
  price: number | null;
  area: number | null;
  rooms: number | null;
  yearBuilt: number | null;
  type: HomeType;
  /** Boligsiden's own type, e.g. condo, villa. */
  rawType: string | null;
  lat: number | null;
  lon: number | null;
  images: string[];
  floorPlanImages: string[];
  /** The plans were checked: dead links, doubles and 3D renders removed. */
  plansChecked?: boolean;
  /** Where on each plan picture the drawing is (shares x, y, w, h), so it can be shown large. */
  planCrops?: Record<string, [number, number, number, number]>;
  /** The floor printed on each drawing ("1. sal" → 1, "Kælder" → -1); null when none could be read. */
  planFloors?: Record<string, number | null>;
  monthlyExpense: number | null;
  energyLabel: string | null;
  bfe: number | null;
  daysOnMarket: number | null;
  priorSales: { date: string; price: number; area?: number | null }[];
  /** Everything else on the broker's page: rent roll, operating costs, leases. */
  facts?: ListingFacts | null;
};

/** One lease in the property: a flat, a shop, a workshop. */
export type Unit = { id: string; name: string; kind: "bolig" | "erhverv"; area: number | null; rentNow: number | null; rentAfter: number | null };

export type ListingFacts = {
  source: string;
  annualRent: number | null;
  rentHousingYear: number | null;
  rentCommercialYear: number | null;
  operatingYear: number | null;
  yieldPct: number | null;
  housingArea: number | null;
  commercialArea: number | null;
  lotArea: number | null;
  unitCount: number | null;
  units: Unit[];
  highlights: string[];
};

/** The member's own description of this property and plan, and what it changes in the numbers. */
export type ProjectProfile = {
  text: string;
  units: Unit[];
  /** Work the price list does not cover, with the member's or the model's price. */
  extraWork: { id: string; text: string; cost: number }[];
  /** Extra monthly running costs (e.g. heating in common areas). */
  extraCosts: { id: string; text: string; amount: number }[];
  /** Short notes on what was understood (from the AI read). */
  notes: string[];
  at: string | null;
  source: string | null;
};

export type Bbr = {
  source: string;
  area: number | null;
  yearBuilt: number | null;
  renovatedYear: number | null;
  floors: number | null;
  roof: string | null;
  wall: string | null;
  heating: string | null;
  unitsInProperty: number | null;
  landTaxYear: number | null;
  publicValue: number | null;
  kommune: string | null;
  fetchedAt: string;
};

export type Assumptions = {
  equity: number;
  buyLtvPct: number;
  buyRatePct: number;
  refiLtvPct: number;
  refiRatePct: number;
  bidragPct: number;
  loanYears: number;
  interestOnlyYears: number;
  renovationMonths: number;
  refiFeePct: number;
  contingencyPct: number;
  vacancyPct: number;
  inflationPct: number;
  appreciationPct: number;
  rentGrowthPct: number;
  /** Monthly running costs while renting, itemised. */
  costs: { label: string; amount: number; source: string }[];
  /** The rent you plan with (kr/md.); null = use the suggested one. */
  rentOverride: number | null;
  /** Where the rent override came from, when it was not typed by the member. */
  rentOverrideSource?: string | null;
  /** Which part of the ARV range the refinance uses. */
  arvCase: "low" | "mid";
  /** Your own kr/m² for a fully renovated home here (sales level); null = from renovated listings. */
  renovatedPpm?: number | null;
  /** The price the member expects to buy at; null = the asking price. Everything is calculated at this price. */
  offerPrice?: number | null;
};

export type Project = {
  id: string;
  owner: string;
  ownerName: string;
  shared: boolean;
  /** An analysis not saved to "Mine projekter" yet: only the owner sees it, and it is removed after DRAFT_DAYS. */
  draft?: boolean;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
  /** Who saved last (id); a newer save by the same member is never a conflict. */
  updatedById?: string;
  version: number;
  title: string;
  listing: Listing;
  bbr: Bbr | null;
  valuation: (Valuation & { fetchedAt: string; sources: string[]; zips: string[] }) | null;
  condition: Condition;
  plan: { /** Keep today's layout and only renovate (no drawn changes). */ keep?: boolean; before: Plan | null; after: Plan | null; imageUrl: string | null; note: string | null; /** The traced image's width in metres, so the drawing stays on top of it. */ imageWidthM?: number | null; /** Drawings for the other floors (key = floor number); the ground floor uses imageUrl/imageWidthM. */ floorImages?: Record<string, { url: string | null; widthM?: number | null }>; /** Where the drawing is on the member's own uploaded picture. */ ownCrop?: [number, number, number, number] | null };
  selection: Selection;
  conditionReport: { fileName: string; uploadedAt: string; items: ConditionItem[]; warnings: string[] } | null;
  rent: { suggested: number | null; ppmMonth: number | null; source: string | null; ruling: RentRuling | null } | null;
  /** Rental ads you found yourselves for similar homes: the strongest rent evidence there is. */
  rentObservations: { id: string; label: string; area: number; rent: number; url?: string }[];
  assumptions: Assumptions;
  illustrations: { roomId: string; url: string; prompt: string; createdAt: string }[];
  notes: string;
  /** Renovated / ordinary / run-down homes for sale in the postnummer (refreshed weekly). */
  market?: MarketSnapshot | null;
  /** Arkitektforslag: the architect agent's validated directions, the approved one and its after pictures. */
  design?: import("./design").Design | null;
  /** The member's own room photos (when the listing has too few): shrunk in the browser, stored as blobs. */
  photos?: OwnPhoto[];
  /** Which room a photo shows, set by the member (photo url → room id). Wins over the architect's guess. */
  photoRooms?: Record<string, string>;
  /** The latest AI architect review, tied to the plan it was made for. */
  architect?: { hash: string; at: string; review: ArchReview } | null;
  /** Leases, extra work and costs that make this project its own (described by the member). */
  profile?: ProjectProfile | null;
  /** The renovation advisor's last written assessment (asked on demand). */
  advice?: Advice | null;
  /** The papers of the purchase (referater, regnskab, vedtægter…) read one by one, and the case seen as a whole. */
  papers?: Papers | null;
  /** The member's own adjustment to the appraisal (kr, negative lowers) and why. */
  appraisal?: { own: number | null; note: string } | null;
  /** What the member plans, in their own words (turned into ticked work by parseWork). */
  renoText?: string;
};

export type Advice = {
  /** Fingerprint of the numbers it was written for (adviceHash). */
  hash?: string;
  at: string;
  /** The assessment in 1-2 sentences. */
  take: string;
  /** Per work key: why keep or drop it. */
  why: Record<string, string>;
  /** Other ways to add value to this home, in words, without amounts. */
  ideas: { title: string; why: string }[];
  warning: string | null;
  /** The AI model that wrote it. */
  source: string | null;
};

export type ArchReview = {
  realistic: "ja" | "delvist" | "nej";
  summary: string;
  points: { level: "ok" | "advarsel" | "fejl"; text: string }[];
  recommend: { id: string; why: string }[];
  avoid: string[];
};

export type ProjectSummary = Pick<Project, "id" | "owner" | "ownerName" | "shared" | "title" | "updatedAt" | "updatedBy" | "draft"> & {
  address: string; price: number | null; image: string | null; verdict: string | null;
  /** Key figures from the last save, for the list page. Missing on projects not saved since Nov 2026. */
  stats?: ProjectStats | null;
};

export type ProjectStats = {
  /** Value after the plan, middle of the range. */
  value: number | null;
  renovation: number;
  /** Own money needed at the peak (purchase + renovation, before refinance). */
  peakCash: number | null;
  /** Own money left in the home after the refinance. */
  cashLeft: number | null;
  cashflow: number | null;
  equityCreated: number | null;
};

export const DEFAULT_ASSUMPTIONS: Assumptions = {
  equity: 350_000,
  buyLtvPct: 80,
  buyRatePct: 4.2,
  refiLtvPct: 75,
  refiRatePct: 4.2,
  bidragPct: 0.8,
  loanYears: 30,
  interestOnlyYears: 0,
  renovationMonths: 4,
  refiFeePct: 1,
  contingencyPct: 15,
  vacancyPct: 4,
  inflationPct: 2,
  appreciationPct: 2,
  rentGrowthPct: 2,
  costs: [],
  rentOverride: null,
  arvCase: "low",
};

/** A room photo the member uploaded; `url` is served by /api/projekter/[id]/fotos/[fid]. */
export type OwnPhoto = { id: string; url: string; at: string };
export const MAX_OWN_PHOTOS = 12;

export function newProject(id: string, owner: { id: string; name: string }, listing: Listing): Project {
  const now = new Date().toISOString();
  return {
    id, owner: owner.id, ownerName: owner.name, shared: false, createdAt: now, updatedAt: now, updatedBy: owner.name, version: 1,
    title: listing.address.split(",")[0] || "Ny bolig",
    listing, bbr: null, valuation: null, condition: "slidt",
    plan: { before: null, after: null, imageUrl: drawingFor(0, null, listing.floorPlanImages, drawingFloors(listing.floorPlanImages, listing.planFloors, listing.type)), note: null },
    selection: EMPTY_SELECTION, conditionReport: null, rent: null, rentObservations: [],
    assumptions: { ...DEFAULT_ASSUMPTIONS, costs: [] }, illustrations: [], notes: "",
  };
}

export type Papers = {
  docs: import("@/lib/mappe/checklist").DocReview[];
  /** The flat's fordelingstal when the member typed it (otherwise it is looked for in the papers). */
  fordelingstal?: { taeller: number | null; naevner: number | null } | null;
  summary?: import("@/lib/mappe/summary").CaseSummary | null;
  summaryAt?: string | null;
};
