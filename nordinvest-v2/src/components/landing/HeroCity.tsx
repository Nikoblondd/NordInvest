import { memo, useId } from "react";
import { House, Pin, Prism, projector, pts, type Shade } from "./iso";

/*
 * The hero picture: a Danish town drawn as an isometric map on the brand green, with one
 * home lifted onto a cream plate — the property being worked out — and pins on the others.
 * Glass labels carry example figures, each saying what it is.
 */

const W = 980, H = 760;
const P = projector(420, -40, 58);

const block = "#27895A";
const lot = "#2E9662";
const bld: Shade[] = [
  { top: "#43AB74", left: "#22804F", right: "#1C6F44" },
  { top: "#3A9F69", left: "#1F7849", right: "#19673F" },
  { top: "#4DB27C", left: "#278756", right: "#20754A" },
];
const plate: Shade = { top: "#F6F0E1", left: "#E4DAC4", right: "#D4C8AE" };
const wall: Shade = { top: "#FFFDF7", left: "#F2ECDD", right: "#E1D7C2" };

// A simple pseudo-random so the town looks the same on every render.
const rnd = (n: number) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

const PITCH = 3.1, SIZE = 2.35;
const blocks: { bx: number; by: number }[] = [];
for (let i = -3; i <= 5; i++) for (let j = -3; j <= 5; j++) blocks.push({ bx: i * PITCH, by: j * PITCH });

// The block the plate sits in.
const HERO = { bx: 2 * PITCH, by: 1 * PITCH };

/** Memoised: the picture is static, so a parent that re-renders often (a typed placeholder) never redraws it. */
export const HeroCity = memo(function HeroCity({ className, anchor = "xMidYMid slice", chips = false }: { className?: string; anchor?: string; chips?: boolean }) {
  const fid = `hc-soft-${useId().replace(/:/g, "")}`;
  return (
    <div className={className}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-full w-full" preserveAspectRatio={anchor} aria-hidden="true">
        <defs>
          <filter id={fid} x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="9" /></filter>
        </defs>

        {/* blocks with their lots and buildings, drawn back to front */}
        {blocks.sort((a, b) => a.bx + a.by - (b.bx + b.by)).map(({ bx, by }, k) => {
          const isHero = bx === HERO.bx && by === HERO.by;
          const corners = [P(bx, by), P(bx + SIZE, by), P(bx + SIZE, by + SIZE), P(bx, by + SIZE)];
          const park = !isHero && rnd(k + 3) > 0.86;
          return (
            <g key={`${bx}-${by}`}>
              <polygon points={pts(corners)} fill={park ? "#35A06A" : block} />
              {park ? (
                [0.5, 1.2, 1.8, 0.9, 1.6].map((f, i) => {
                  const [cx, cy] = P(bx + f, by + ((i * 0.47) % 1.9) + 0.3);
                  return <ellipse key={i} cx={cx} cy={cy} rx={9} ry={5} fill="#1E7245" opacity={0.75} />;
                })
              ) : isHero ? null : (
                [0, 1].flatMap((i) => [0, 1].map((j) => {
                  const r = rnd(k * 7 + i * 3 + j);
                  const x0 = bx + 0.18 + i * 1.12, y0 = by + 0.18 + j * 1.12;
                  if (r < 0.5) return <polygon key={`${i}${j}`} points={pts([P(x0, y0), P(x0 + 0.92, y0), P(x0 + 0.92, y0 + 0.92), P(x0, y0 + 0.92)])} fill={lot} />;
                  const hgt = 0.08 + (r - 0.5) * 0.36;
                  return <Prism key={`${i}${j}`} P={P} x0={x0} y0={y0} x1={x0 + 0.9} y1={y0 + 0.9} z1={hgt} c={bld[Math.floor(r * 3) % 3]} />;
                }))
              )}
            </g>
          );
        })}

        {/* a road line running through the town */}
        <path d={`M${P(-9, 4.7).join(" ")} L${P(16, 4.7).join(" ")}`} stroke="#ffffff" strokeOpacity={0.16} strokeWidth={10} strokeLinecap="round" />
        <path d={`M${P(7.8, -9).join(" ")} L${P(7.8, 16).join(" ")}`} stroke="#ffffff" strokeOpacity={0.12} strokeWidth={10} strokeLinecap="round" />

        {/* the plate with the home being worked out */}
        <g>
          <polygon points={pts([P(HERO.bx + 0.1, HERO.by + 0.4, 0), P(HERO.bx + SIZE + 0.4, HERO.by + 0.4, 0), P(HERO.bx + SIZE + 0.4, HERO.by + SIZE + 0.5, 0), P(HERO.bx + 0.1, HERO.by + SIZE + 0.5, 0)])} fill="#0B2D1C" opacity={0.28} filter={`url(#${fid})`} />
          <Prism P={P} x0={HERO.bx - 0.15} y0={HERO.by - 0.15} x1={HERO.bx + SIZE + 0.15} y1={HERO.by + SIZE + 0.15} z1={0.3} c={plate} />
          {/* parking lines on the plate */}
          {[0.25, 0.65, 1.05].map((f) => (
            <path key={f} d={`M${P(HERO.bx + SIZE - 0.05, HERO.by + f, 0.3).join(" ")} L${P(HERO.bx + SIZE - 0.45, HERO.by + f, 0.3).join(" ")}`} stroke="#D9CEB6" strokeWidth={2} strokeLinecap="round" />
          ))}
          <House P={P} x={HERO.bx + 0.35} y={HERO.by + 0.95} w={1.45} d={1.05} h={0.72} roof={0.5} z={0.3} wall={wall} roofC={{ near: "#17603A", far: "#124D2F", gable: "#E9E0CC" }} />
          {/* a small tree */}
          <ellipse cx={P(HERO.bx + 2.05, HERO.by + 2.05, 0.3)[0]} cy={P(HERO.bx + 2.05, HERO.by + 2.05, 0.3)[1] - 14} rx={13} ry={15} fill="#2C9460" />
          <ellipse cx={P(HERO.bx + 2.05, HERO.by + 2.05, 0.3)[0] + 4} cy={P(HERO.bx + 2.05, HERO.by + 2.05, 0.3)[1] - 12} rx={7} ry={10} fill="#1E7245" opacity={0.6} />
        </g>

        {/* pins on other homes */}
        <g className="ni-bob" style={{ ["--d" as string]: "0s" }}><Pin px={P(HERO.bx + 1.1, HERO.by + 1.5, 1.6)[0]} py={P(HERO.bx + 1.1, HERO.by + 1.5, 1.6)[1]} r={30} fill="#17603A" dark="#0B2D1C" /></g>
        <g className="ni-bob" style={{ ["--d" as string]: "0.6s" }}><Pin px={P(-0.6, 3.6, 0.6)[0]} py={P(-0.6, 3.6, 0.6)[1]} r={15} fill="#E2673F" dark="#A9411F" /></g>
        <g className="ni-bob" style={{ ["--d" as string]: "1.2s" }}><Pin px={P(4.2, -2.4, 0.6)[0]} py={P(4.2, -2.4, 0.6)[1]} r={14} fill="#FBF7EE" dark="#C9BFA8" dot="#17603A" /></g>
        <g className="ni-bob" style={{ ["--d" as string]: "0.3s" }}><Pin px={P(10.4, 3.2, 0.6)[0]} py={P(10.4, 3.2, 0.6)[1]} r={14} fill="#2F62D0" dark="#1B3F93" /></g>
        <g className="ni-bob" style={{ ["--d" as string]: "0.9s" }}><Pin px={P(9.6, 8.6, 0.6)[0]} py={P(9.6, 8.6, 0.6)[1]} r={14} fill="#E6A93A" dark="#A8741A" /></g>
        <g className="ni-bob" style={{ ["--d" as string]: "1.5s" }}><Pin px={P(3.4, 9.4, 0.6)[0]} py={P(3.4, 9.4, 0.6)[1]} r={14} fill="#7C62E6" dark="#4A35AE" /></g>
        <g className="ni-bob" style={{ ["--d" as string]: "0.45s" }}><Pin px={P(1.2, 6.6, 0.6)[0]} py={P(1.2, 6.6, 0.6)[1]} r={13} fill="#141816" dark="#000" /></g>
        {chips && (
          <g>
            <Chip fid={fid} at={P(HERO.bx - 0.15, HERO.by + SIZE + 0.15, 0.15)} place="left" label="Værdi efter renovering" value="3,1–3,4 mio. kr." i={0} />
            <Chip fid={fid} at={P(10.4, 3.2, 0.6)} place="above" label="Udlejning, cash flow" value="+1.240 kr./md." i={1} />
            <Chip fid={fid} at={P(9.6, 8.6, 0.6)} place="below" label="Flip, fortjeneste efter skat" value="+186.000 kr." i={2} />
          </g>
        )}
      </svg>
    </div>
  );
});

/** A glass label drawn in the picture, centred above `at`. */
function Chip({ fid, at, label, value, i, place }: { fid: string; at: [number, number]; label: string; value: string; i: number; place: "above" | "below" | "left" }) {
  const w = Math.max(label.length * 6.6, value.length * 9.6) + 30, h = 54;
  const x = place === "left" ? at[0] - w - 18 : at[0] - w / 2;
  const y = place === "left" ? at[1] - h / 2 : place === "above" ? at[1] - 14 * 3.4 - 12 - h : at[1] + 16;
  return (
    <g className="ni-chip" style={{ ["--i" as string]: i }}>
      <rect x={x} y={y + 6} width={w} height={h} rx={16} fill="#0B2D1C" opacity={0.14} filter={`url(#${fid})`} />
      <rect x={x} y={y} width={w} height={h} rx={16} fill="#FFFFFF" fillOpacity={0.84} stroke="#FFFFFF" strokeOpacity={0.9} />
      <text x={x + 15} y={y + 21} fontSize={12} fontWeight={500} fill="#0F1311" fillOpacity={0.62} fontFamily="var(--font-geist), system-ui, sans-serif">{label}</text>
      <text x={x + 15} y={y + 42} fontSize={17} fontWeight={600} fill="#0F1311" fontFamily="var(--font-display), system-ui, sans-serif" letterSpacing="-0.01em">{value}</text>
    </g>
  );
}
