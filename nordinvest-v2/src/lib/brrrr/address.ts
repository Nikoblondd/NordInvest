/* Small address helpers shared by import, map and preview. */
/** Danish floor notation: "st." for ground, "kl." for basement, "2." otherwise. */
export function fmtFloor(floor: string | number | null | undefined, door?: string | null): string {
  if (floor == null || floor === "") return "";
  const f = String(floor).toLowerCase();
  const name = f === "0" || f === "st" ? "st." : f === "-1" || f === "kl" ? "kl." : `${f}.`;
  return `, ${name}${door ? ` ${door}` : ""}`;
}
