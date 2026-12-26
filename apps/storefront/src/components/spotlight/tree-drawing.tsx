import { cn } from "@/lib/cn";

/*
 * The growth tree, drawn from numbers: five main branches split into twigs, and every twig carries leaves. The "random"
 * spread comes from a fixed seed, so the server and the browser draw the same tree. The leaves are merged into a few
 * paths per branch and colour, which keeps several hundred of them to a few dozen elements.
 */

type Pt = [number, number];
type Limb = { from: Pt; c1: Pt; c2: Pt; to: Pt; width: number };

const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const n = (v: number) => Math.round(v * 10) / 10;

/** The numbered branches, lowest first; each ends at its number. */
const MAIN: Limb[] = [
  { from: [238, 396], c1: [196, 384], c2: [146, 366], to: [92, 318], width: 12 },
  { from: [243, 366], c1: [288, 350], c2: [336, 330], to: [390, 286], width: 11 },
  { from: [238, 322], c1: [204, 298], c2: [160, 262], to: [124, 200], width: 9.5 },
  { from: [243, 290], c1: [278, 262], c2: [318, 226], to: [346, 164], width: 8.5 },
  { from: [240, 250], c1: [236, 204], c2: [228, 154], to: [232, 96], width: 8 },
];
/** Unnumbered limbs that fill the crown between the numbered ones. */
const FILL: Limb[] = [
  { from: [238, 268], c1: [214, 226], c2: [186, 184], to: [172, 132], width: 5.5 },
  { from: [242, 252], c1: [258, 212], c2: [278, 168], to: [292, 116], width: 5.5 },
  { from: [196, 382], c1: [160, 352], c2: [126, 300], to: [84, 262], width: 5 },
  { from: [286, 350], c1: [322, 318], c2: [362, 270], to: [394, 226], width: 5 },
];

const at = ({ from: a, c1: b, c2: c, to: d }: Limb, t: number): Pt => {
  const u = 1 - t;
  const mix = (i: 0 | 1) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i];
  return [mix(0), mix(1)];
};
const headingAt = (limb: Limb, t: number) => {
  const [x0, y0] = at(limb, t - 0.02);
  const [x1, y1] = at(limb, t);
  return Math.atan2(y1 - y0, x1 - x0);
};

/** A limb as a filled shape that narrows from its base to its tip. */
function taper(limb: Limb): string {
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const [x, y] = at(limb, t);
    const side = headingAt(limb, Math.max(t, 0.02)) + Math.PI / 2;
    const half = (limb.width * (1 - t * 0.78)) / 2;
    left.push(`${n(x + Math.cos(side) * half)} ${n(y + Math.sin(side) * half)}`);
    right.unshift(`${n(x - Math.cos(side) * half)} ${n(y - Math.sin(side) * half)}`);
  }
  return `M${left.join("L")}L${right.join("L")}Z`;
}

const BACK = ["fill-forest-700", "fill-[#3f7a4c]"] as const;
const FRONT = ["fill-[#5a9a5c]", "fill-[#78bd79]", "fill-sage"] as const;

function foliage(limb: Limb, seed: number) {
  const rand = seeded(seed);
  const back = BACK.map(() => "");
  const front = FRONT.map(() => "");
  let veins = "";
  let twigs = "";

  const leaf = (x: number, y: number, angle: number, size: number) => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const p = (lx: number, ly: number) => `${n(x + (lx * cos - ly * sin) * size)} ${n(y + (lx * sin + ly * cos) * size)}`;
    // pointed at the tip, widest near the stalk
    const d = `M${p(0, 0)}C${p(0.22, -0.34)} ${p(0.62, -0.32)} ${p(1, 0)}C${p(0.62, 0.32)} ${p(0.22, 0.34)} ${p(0, 0)}Z`;
    if (rand() < 0.36) back[Math.floor(rand() * back.length)] += d;
    else {
      front[Math.floor(rand() * front.length)] += d;
      veins += `M${p(0.08, 0)}L${p(0.86, 0)}`;
    }
  };

  const count = limb.width > 6 ? 13 : 9;
  for (let i = 0; i < count; i++) {
    const t = 0.34 + (i / (count - 1)) * 0.66;
    const [x, y] = at(limb, t);
    const side = i % 2 ? 1 : -1;
    const angle = headingAt(limb, t) + side * (0.5 + rand() * 0.6);
    const length = 26 + rand() * 26;
    const bend = angle - side * 0.35;
    const tip: Pt = [x + Math.cos(bend) * length, y + Math.sin(bend) * length];
    twigs += `M${n(x)} ${n(y)}Q${n(x + Math.cos(angle) * length * 0.5)} ${n(y + Math.sin(angle) * length * 0.5)} ${n(tip[0])} ${n(tip[1])}`;
    for (let k = 1; k <= 5; k++) {
      const f = k / 5;
      leaf(x + (tip[0] - x) * f, y + (tip[1] - y) * f, bend + (k % 2 ? 1 : -1) * (0.5 + rand() * 0.55), 13 + rand() * 7);
    }
    leaf(tip[0], tip[1], bend + (rand() - 0.5) * 0.4, 16 + rand() * 6);
  }
  return { back, front, veins, twigs };
}

const LIMBS = [...FILL, ...MAIN];
const LEAVES = LIMBS.map((limb, i) => foliage(limb, 7919 * (i + 3)));
/** Limbs leaf out in order, from the lowest to the crown. */
const delayOf = (limb: Limb) => 700 + Math.round((396 - limb.from[1]) * 6);

const LEAF_IN =
  "origin-center scale-75 opacity-0 transition-[opacity,scale] duration-1000 ease-out [transform-box:fill-box] group-data-[shown]:scale-100 group-data-[shown]:opacity-100 motion-reduce:transition-none";
const FADE_IN = "opacity-0 transition-opacity duration-700 group-data-[shown]:opacity-100 motion-reduce:transition-none";

/** Decorative: the numbered list beside it says everything the tree shows. */
export function TreeDrawing({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 480 560" aria-hidden className={cn("overflow-visible", className)}>
      <defs>
        <linearGradient id="tree-bark" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#6d5434" />
          <stop offset="0.45" stopColor="#b3935c" />
          <stop offset="1" stopColor="#5c4529" />
        </linearGradient>
        <radialGradient id="tree-glow">
          <stop offset="0" stopColor="var(--color-sage)" stopOpacity="0.2" />
          <stop offset="1" stopColor="var(--color-sage)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx={240} cy={230} rx={240} ry={210} fill="url(#tree-glow)" />
      <ellipse cx={240} cy={497} rx={130} ry={9} className="fill-forest-800" />

      {LIMBS.map((limb, i) => (
        <g key={i} className={LEAF_IN} style={{ transitionDelay: `${delayOf(limb)}ms` }}>
          {LEAVES[i]!.back.map((d, k) => <path key={k} d={d} className={BACK[k]} />)}
        </g>
      ))}

      {/* wood: roots, trunk and limbs grow up from the ground */}
      <g className="origin-bottom scale-y-0 transition-[scale] duration-[1400ms] ease-out [transform-box:fill-box] group-data-[shown]:scale-y-100 motion-reduce:transition-none">
        <path
          d="M221 494 C 208 500, 186 502, 158 516 C 184 510, 204 510, 220 505 C 212 514, 204 520, 198 530 C 212 522, 224 514, 233 505 C 236 514, 238 524, 242 534 C 244 522, 246 514, 249 505 C 260 514, 274 520, 288 527 C 278 516, 270 510, 264 504 C 282 508, 302 508, 326 514 C 300 502, 274 500, 260 494 C 250 470, 250 430, 251 392 C 252 340, 247 292, 243 244 L 237 244 C 235 292, 231 340, 230 392 C 230 430, 231 470, 221 494 Z"
          fill="url(#tree-bark)"
        />
        {LIMBS.map((limb, i) => <path key={i} d={taper(limb)} fill="#9a7c4c" />)}
        {LEAVES.map((l, i) => <path key={i} d={l.twigs} fill="none" stroke="#8a6d42" strokeWidth={1.3} strokeLinecap="round" />)}
        <path d="M236 488 C 239 450, 235 420, 238 384 M244 492 C 246 456, 243 430, 245 396 M240 372 C 241 340, 239 316, 240 286 M231 480 C 234 462, 233 448, 234 430" fill="none" stroke="#4b3820" strokeOpacity={0.6} strokeWidth={1.2} strokeLinecap="round" />
      </g>

      {LIMBS.map((limb, i) => (
        <g key={i} className={LEAF_IN} style={{ transitionDelay: `${delayOf(limb) + 150}ms` }}>
          {LEAVES[i]!.front.map((d, k) => <path key={k} d={d} className={FRONT[k]} />)}
          <path d={LEAVES[i]!.veins} fill="none" strokeWidth={0.6} className="stroke-forest-950/35" />
        </g>
      ))}

      {MAIN.map((limb, i) => (
        <g key={i} className={FADE_IN} style={{ transitionDelay: `${delayOf(limb) + 600}ms` }}>
          <circle cx={limb.to[0]} cy={limb.to[1]} r={16} className="fill-forest-950 stroke-brass" strokeWidth={2} />
          <text x={limb.to[0]} y={limb.to[1] + 5.5} textAnchor="middle" className="fill-brass font-display text-[16px] font-semibold">{i + 1}</text>
        </g>
      ))}
      <text x={240} y={22} textAnchor="middle" className="fill-ivory/70 font-display text-[14px] tracking-[0.2em]">2026</text>
      <text x={240} y={556} textAnchor="middle" className="fill-ivory/70 font-display text-[14px] tracking-[0.2em]">2011</text>
    </svg>
  );
}
