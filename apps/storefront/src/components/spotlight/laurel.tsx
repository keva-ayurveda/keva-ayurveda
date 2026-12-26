const r1 = (v: number) => Math.round(v * 10) / 10;

/** One laurel branch, curving up the left side: a stem with leaves in pairs, smaller towards the tip. */
const BRANCH = (() => {
  const at = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return [100 - Math.cos(a) * 74, 62 + Math.sin(a) * 50] as const;
  };
  let leaves = "";
  const stem: string[] = [];
  const COUNT = 10;
  for (let i = 0; i <= COUNT; i++) {
    const deg = 66 - (i / COUNT) * 122;
    const [x, y] = at(deg);
    const [nx, ny] = at(deg - 1);
    const heading = Math.atan2(ny - y, nx - x);
    stem.push(`${r1(x)} ${r1(y)}`);
    const size = 17 - i * 0.55;
    for (const side of i === COUNT ? [0] : [-1, 1]) {
      const angle = heading + side * 0.62;
      const p = (lx: number, ly: number) =>
        `${r1(x + (lx * Math.cos(angle) - ly * Math.sin(angle)) * size)} ${r1(y + (lx * Math.sin(angle) + ly * Math.cos(angle)) * size)}`;
      leaves += `M${p(0, 0)}C${p(0.3, -0.36)} ${p(0.72, -0.28)} ${p(1, 0)}C${p(0.72, 0.28)} ${p(0.3, 0.36)} ${p(0, 0)}Z`;
    }
  }
  return { leaves, stem: `M${stem.join("L")}` };
})();

/** A pair of laurel branches in the current text colour. */
export function Laurel({ className }: { className?: string }) {
  const half = (
    <>
      <path d={BRANCH.stem} fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" />
      <path d={BRANCH.leaves} fill="currentColor" />
    </>
  );
  return (
    <svg viewBox="0 0 200 120" aria-hidden className={className}>
      <g>{half}</g>
      <g transform="translate(200 0) scale(-1 1)">{half}</g>
    </svg>
  );
}
