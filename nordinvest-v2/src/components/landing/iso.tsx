/*
 * Small isometric drawing kit for the landing illustrations. Everything is plain SVG drawn
 * from coordinates, so the pictures stay sharp at any size and need no image files.
 * World axes: x runs down-right, y runs down-left, z runs up. One unit is `u` pixels.
 */

export type Pt = [number, number];
export type Proj = (x: number, y: number, z?: number) => Pt;

export const projector = (ox: number, oy: number, u: number): Proj => (x, y, z = 0) => [ox + (x - y) * u * 0.866, oy + (x + y) * u * 0.5 - z * u];

export const pts = (p: Pt[]) => p.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(" ");

export type Shade = { top: string; left: string; right: string };

/** A box from (x0,y0,z0) to (x1,y1,z1): top, front-left (y = y1) and front-right (x = x1) faces. */
export function Prism({ P, x0, y0, x1, y1, z0 = 0, z1, c, stroke }: { P: Proj; x0: number; y0: number; x1: number; y1: number; z0?: number; z1: number; c: Shade; stroke?: string }) {
  const s = stroke ? { stroke, strokeWidth: 0.6, strokeLinejoin: "round" as const } : {};
  return (
    <g>
      <polygon points={pts([P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)])} fill={c.left} {...s} />
      <polygon points={pts([P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)])} fill={c.right} {...s} />
      <polygon points={pts([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)])} fill={c.top} {...s} />
    </g>
  );
}

/** A small house: walls, a gable roof along x, a door and windows. */
export function House({ P, x, y, w = 1.6, d = 1.2, h = 0.8, roof = 0.55, wall, roofC, z = 0 }: { P: Proj; x: number; y: number; w?: number; d?: number; h?: number; roof?: number; wall: Shade; roofC: { near: string; far: string; gable?: string }; z?: number }) {
  const x1 = x + w, y1 = y + d, ym = y + d / 2, zt = z + h, zr = zt + roof, o = 0.12;
  return (
    <g>
      <Prism P={P} x0={x} y0={y} x1={x1} y1={y1} z0={z} z1={zt} c={wall} />
      {/* gable on the near-right end */}
      <polygon points={pts([P(x1, y, zt), P(x1, y1, zt), P(x1, ym, zr)])} fill={roofC.gable ?? wall.right} />
      {/* far roof plane, then near roof plane */}
      <polygon points={pts([P(x - o, y - o, zt), P(x1 + o, y - o, zt), P(x1 + o, ym, zr), P(x - o, ym, zr)])} fill={roofC.far} />
      <polygon points={pts([P(x - o, ym, zr), P(x1 + o, ym, zr), P(x1 + o, y1 + o, zt), P(x - o, y1 + o, zt)])} fill={roofC.near} />
      {/* door and windows on the front-left face */}
      <polygon points={pts([P(x + w * 0.42, y1, z), P(x + w * 0.58, y1, z), P(x + w * 0.58, y1, z + h * 0.62), P(x + w * 0.42, y1, z + h * 0.62)])} fill={roofC.near} opacity={0.9} />
      {[0.14, 0.7].map((f) => (
        <polygon key={f} points={pts([P(x + w * f, y1, z + h * 0.38), P(x + w * (f + 0.16), y1, z + h * 0.38), P(x + w * (f + 0.16), y1, z + h * 0.7), P(x + w * f, y1, z + h * 0.7)])} fill="#2B3A33" opacity={0.55} />
      ))}
    </g>
  );
}

/** A map pin with its tip at (px, py). */
export function Pin({ px, py, r = 14, fill, dark, dot = "#fff", shadow = true }: { px: number; py: number; r?: number; fill: string; dark: string; dot?: string; shadow?: boolean }) {
  const cy = py - 1.7 * r;
  const d = `M${px} ${py} C${px - 0.32 * r} ${py - 0.55 * r} ${px - r} ${cy + 0.75 * r} ${px - r} ${cy} A${r} ${r} 0 1 1 ${px + r} ${cy} C${px + r} ${cy + 0.75 * r} ${px + 0.32 * r} ${py - 0.55 * r} ${px} ${py}Z`;
  const half = `M${px} ${py} C${px + 0.32 * r} ${py - 0.55 * r} ${px + r} ${cy + 0.75 * r} ${px + r} ${cy} A${r} ${r} 0 0 0 ${px} ${cy - r}Z`;
  return (
    <g>
      {shadow && <ellipse cx={px + r * 0.35} cy={py + 1} rx={r * 0.85} ry={r * 0.32} fill="#0B2D1C" opacity={0.22} />}
      <path d={d} fill={fill} />
      <path d={half} fill={dark} opacity={0.55} />
      <circle cx={px - r * 0.08} cy={cy} r={r * 0.4} fill={dot} />
    </g>
  );
}

/** Film grain as an SVG filter, laid over a picture with low opacity. */
export function GrainDefs({ id, freq = 0.9, opacity = 0.32 }: { id: string; freq?: number; opacity?: number }) {
  return (
    <filter id={id} x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency={freq} numOctaves={2} stitchTiles="stitch" />
      <feColorMatrix type="matrix" values={`0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${opacity} 0`} />
      <feComposite in2="SourceGraphic" operator="in" />
    </filter>
  );
}
