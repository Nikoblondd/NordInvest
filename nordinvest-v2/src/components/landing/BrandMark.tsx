/** The NordInvest mark: an N on a rounded square with a green dot. Plain SVG, safe in server components. */
export function BrandMark({ size = 26, tone = "ink" }: { size?: number; tone?: "ink" | "green" }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" className="shrink-0">
      <rect width="120" height="120" rx="32" fill={tone === "ink" ? "#0F1311" : "#17603A"} />
      <path d="M30 92V36h11l36 37V36h11v56H77L41 55v37H30z" fill="#FBF7EE" />
      <circle cx="90" cy="28" r="9" fill={tone === "ink" ? "#4CC283" : "#B9EFCD"} />
    </svg>
  );
}
