import type { Metadata } from "next";
import { PlanMap } from "@/components/brrrr/PlanMap";

export const metadata: Metadata = { title: "Kort" };

export default async function MapPage(props: { searchParams: Promise<{ lat?: string; lon?: string }> }) {
  const searchParams = await props.searchParams;
  const lat = Number(searchParams.lat), lon = Number(searchParams.lon);
  return <PlanMap center={Number.isFinite(lat) && Number.isFinite(lon) && lat ? [lat, lon] : null} />;
}
