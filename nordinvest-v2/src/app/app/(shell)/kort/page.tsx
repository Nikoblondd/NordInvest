import type { Metadata } from "next";
import { PlanMap } from "@/components/brrrr/PlanMap";

export const metadata: Metadata = { title: "Kort" };

export default function MapPage({ searchParams }: { searchParams: { lat?: string; lon?: string } }) {
  const lat = Number(searchParams.lat), lon = Number(searchParams.lon);
  return <PlanMap center={Number.isFinite(lat) && Number.isFinite(lon) && lat ? [lat, lon] : null} />;
}
