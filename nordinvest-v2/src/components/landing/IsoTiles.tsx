import { House, Prism, projector, pts, type Shade } from "./iso";

/*
 * Six small isometric tiles, one per kind of investment NordInvest works out.
 * Each is a coloured slab with one object on it, drawn in code.
 */

const P = projector(100, 52, 30);
const SLAB = 3;

type Tone = { slab: Shade };
const tone = (top: string, left: string, right: string): Tone => ({ slab: { top, left, right } });
const T = {
  green: tone("#2E9A62", "#23804F", "#1C6F44"),
  coral: tone("#E2673F", "#C2502C", "#A9411F"),
  blue: tone("#2F62D0", "#2550B0", "#1B3F93"),
  amber: tone("#E6A93A", "#C98E22", "#A8741A"),
  violet: tone("#7C62E6", "#634BCB", "#4A35AE"),
  ink: tone("#2A302D", "#1A1E1C", "#0F1311"),
};
const cream: Shade = { top: "#FFFDF7", left: "#F2ECDD", right: "#E1D7C2" };

function Slab({ t, children }: { t: Tone; children?: React.ReactNode }) {
  return (
    <svg viewBox="0 -34 200 204" className="h-auto w-full" aria-hidden="true">
      <ellipse cx="100" cy="148" rx="70" ry="11" fill="#0F1311" opacity="0.08" />
      <Prism P={P} x0={0} y0={0} x1={SLAB} y1={SLAB} z0={-0.35} z1={0} c={t.slab} />
      <polygon points={pts([P(0, 0), P(SLAB, 0), P(SLAB, SLAB), P(0, SLAB)])} fill={t.slab.top} filter="url(#tile-grain)" />
      {children}
    </svg>
  );
}

export function TileDefs() {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden="true">
      <defs>
        <filter id="tile-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves={2} stitchTiles="stitch" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.35 0" result="g" />
          <feComposite in="g" in2="SourceGraphic" operator="in" result="gi" />
          <feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="gi" /></feMerge>
        </filter>
      </defs>
    </svg>
  );
}

export const TILES: { key: string; title: string; sub: string; art: React.ReactNode }[] = [
  {
    key: "udlejning", title: "Udlejning", sub: "Cash flow og afkast",
    art: <Slab t={T.green}><House P={P} x={0.7} y={0.85} w={1.6} d={1.25} h={0.85} roof={0.6} wall={cream} roofC={{ near: "#17603A", far: "#124D2F", gable: "#E9E0CC" }} /></Slab>,
  },
  {
    key: "flip", title: "Flip", sub: "Fortjeneste efter skat",
    art: (
      <Slab t={T.coral}>
        <Prism P={P} x0={1.4} y0={1.4} x1={1.55} y1={1.55} z1={2.1} c={{ top: "#EDE4D0", left: "#D9CDB3", right: "#C8BB9F" }} />
        <polygon points={pts([P(1.55, 1.4, 1.95), P(1.55, 2.6, 1.95), P(1.55, 2.6, 1.2), P(1.55, 1.4, 1.2)])} fill="#FFFDF7" />
        <polygon points={pts([P(1.55, 1.6, 1.75), P(1.55, 2.4, 1.75), P(1.55, 2.4, 1.6), P(1.55, 1.6, 1.6)])} fill="#C2502C" />
        <polygon points={pts([P(1.55, 1.6, 1.5), P(1.55, 2.2, 1.5), P(1.55, 2.2, 1.38), P(1.55, 1.6, 1.38)])} fill="#C2502C" opacity={0.7} />
      </Slab>
    ),
  },
  {
    key: "brrrr", title: "BRRRR", sub: "Køb, renovér, lej ud, omlæg",
    art: (
      <Slab t={T.blue}>
        <ellipse cx={P(1.0, 1.6, 0.12)[0]} cy={P(1.0, 1.6, 0.12)[1]} rx="22" ry="12" fill="#FFFDF7" />
        <ellipse cx={P(1.0, 1.6, 0.12)[0]} cy={P(1.0, 1.6, 0.12)[1]} rx="11" ry="6" fill="#2F62D0" />
        <Prism P={P} x0={1.35} y0={1.45} x1={2.6} y1={1.75} z1={0.18} c={cream} />
        <Prism P={P} x0={2.15} y0={1.75} x1={2.35} y1={2.0} z1={0.18} c={cream} />
        <Prism P={P} x0={2.45} y0={1.75} x1={2.6} y1={1.95} z1={0.18} c={cream} />
      </Slab>
    ),
  },
  {
    key: "erhverv", title: "Erhverv", sub: "Udlejningsejendomme",
    art: (
      <Slab t={T.amber}>
        <Prism P={P} x0={0.8} y0={0.7} x1={1.9} y1={1.8} z1={2.3} c={cream} />
        <Prism P={P} x0={1.9} y0={1.4} x1={2.5} y1={2.3} z1={1.2} c={cream} />
        {Array.from({ length: 6 }).flatMap((_, r) => [0.95, 1.3, 1.65].map((x) => (
          <polygon key={`${r}-${x}`} points={pts([P(x, 1.8, 0.25 + r * 0.34), P(x + 0.18, 1.8, 0.25 + r * 0.34), P(x + 0.18, 1.8, 0.45 + r * 0.34), P(x, 1.8, 0.45 + r * 0.34)])} fill="#8C6A2C" opacity={0.55} />
        )))}
      </Slab>
    ),
  },
  {
    key: "foraeldrekoeb", title: "Forældrekøb", sub: "Barnet lejer, I ejer",
    art: (
      <Slab t={T.violet}>
        <Prism P={P} x0={0.7} y0={0.8} x1={2.3} y1={2.0} z1={1.5} c={cream} />
        <Prism P={P} x0={0.6} y0={0.7} x1={2.4} y1={2.1} z0={1.5} z1={1.62} c={{ top: "#634BCB", left: "#4A35AE", right: "#3C2B90" }} />
        {[0.3, 0.85].flatMap((z) => [0.95, 1.5].map((x) => (
          <polygon key={`${z}-${x}`} points={pts([P(x, 2.0, z), P(x + 0.32, 2.0, z), P(x + 0.32, 2.0, z + 0.36), P(x, 2.0, z + 0.36)])} fill="#4A35AE" opacity={0.55} />
        )))}
      </Slab>
    ),
  },
  {
    key: "plantegning", title: "Plantegning", sub: "Ombygning med pris",
    art: (
      <Slab t={T.ink}>
        <Prism P={P} x0={0.45} y0={0.45} x1={2.55} y1={2.55} z1={0.05} c={{ top: "#FBF7EE", left: "#E4DAC4", right: "#D4C8AE" }} />
        {[[0.45, 1.4, 2.55, 1.4], [1.5, 0.45, 1.5, 1.4], [1.9, 1.4, 1.9, 2.55]].map(([a, b, c, d], i) => (
          <Prism key={i} P={P} x0={Math.min(a, c) - 0.03} y0={Math.min(b, d) - 0.03} x1={Math.max(a, c) + 0.03} y1={Math.max(b, d) + 0.03} z0={0.05} z1={0.32} c={{ top: "#2A302D", left: "#1A1E1C", right: "#0F1311" }} />
        ))}
      </Slab>
    ),
  },
];
