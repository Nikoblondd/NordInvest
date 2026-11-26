import Link from "next/link";
import { BrandMark } from "./landing/BrandMark";
import { clsx } from "@/lib/clsx";

// Server component: the brand mark as inline SVG, no image request.

function Mark({ size, variant }: { size: number; variant: "dark" | "light" }) {
  return <BrandMark size={size} className={variant === "light" ? "text-white" : "text-[#0F1311]"} />;
}

export function Logo({
  className,
  size = 30,
  href = "/",
  variant = "dark",
}: {
  className?: string;
  size?: number;
  href?: string | null;
  variant?: "dark" | "light";
}) {
  const content = (
    <span className={clsx("flex items-center gap-2", className)}>
      <Mark size={size} variant={variant} />
      <span
        className={clsx(
          "font-[family-name:var(--font-display)] text-xl font-bold tracking-[-0.03em]",
          variant === "light" ? "text-white" : "text-[#0F1311]",
        )}
      >
        NordInvest
      </span>
    </span>
  );

  if (href === null) return content;
  return (
    <Link href={href} aria-label="NordInvest">
      {content}
    </Link>
  );
}
