/**
 * Size charts and fit rules for the shopper connector.
 *
 * COPIED from apps/storefront/components/SizeGuide.tsx, which is the source of truth (it renders
 * the published guide on every product page). If a measurement changes there, change it here too:
 * an assistant quoting a different chest size from the product page comes back as a return.
 * Garment (flat) measurements, in inches and centimetres exactly as the brand publishes them.
 */

export type Fit = 'oversized' | 'regular' | 'polo';
type Cell = number | string;

interface Chart {
  sizes: string[];
  chest: { inches: Cell[]; cm: Cell[] };
  length: { inches: Cell[]; cm: Cell[] };
}

const REGULAR: Chart = {
  sizes: ['S', 'M', 'L', 'XL'],
  chest: { inches: ['35–36', '37–38', '39–40', '41–42'], cm: ['91–96', '96–101', '101–106', '106–111'] },
  length: { inches: [26, 27, 27.5, 28], cm: [66, 69, 70, 71] },
};

export const CHARTS: Record<Fit, Chart> = {
  oversized: {
    sizes: ['S', 'M', 'L', 'XL'],
    chest: { inches: [47, 49, 51, 53], cm: [119, 124, 129, 134] },
    length: { inches: [27.5, 28, 28.5, 29], cm: [69, 71, 72, 73] },
  },
  regular: REGULAR,
  // The brand's polo pages publish the regular chart.
  polo: REGULAR,
};

const FIT_PATTERNS: [RegExp, Fit][] = [
  [/oversiz/i, 'oversized'],
  [/\bpolo\b/i, 'polo'],
  [/regular[\s-]*fit/i, 'regular'],
];

/** Same rule as the storefront: the title decides, tags break a tie, regular is the fallback. */
export function resolveFit({ tags, title }: { tags: string[]; title: string }): Fit {
  for (const [pattern, fit] of FIT_PATTERNS) if (pattern.test(title)) return fit;
  const tagged = tags.join(' ');
  for (const [pattern, fit] of FIT_PATTERNS) if (pattern.test(tagged)) return fit;
  return 'regular';
}

export function chartRows(fit: Fit) {
  const c = CHARTS[fit];
  return c.sizes.map((size, i) => ({
    size,
    chestInches: c.chest.inches[i],
    chestCm: c.chest.cm[i],
    lengthInches: c.length.inches[i],
    lengthCm: c.length.cm[i],
  }));
}

const upper = (cell: Cell) => (typeof cell === 'number' ? cell : Number(String(cell).split('–').pop()));
const ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];

/**
 * Ease added to the wearer's body chest to pick a garment. Oversized is cut about 10" over the
 * body for the dropped-shoulder line. The regular chart is published in body-chest terms (35–36" at S), so it needs none.
 */
const EASE_INCHES: Record<Fit, number> = { oversized: 10, regular: 0, polo: 0 };

export interface SizeAdvice {
  fit: Fit;
  size: string | null;
  reason: string;
  chart: ReturnType<typeof chartRows>;
}

/**
 * A size from body chest (inches or cm) or the size the shopper usually wears. Body chest wins
 * when both are given. Returns size null, with the reason, when the measurement is off the chart.
 */
export function recommendSize(fit: Fit, input: { chestInches?: number; chestCm?: number; usualSize?: string; preferLoose?: boolean }): SizeAdvice {
  const c = CHARTS[fit];
  const chart = chartRows(fit);
  const chest = input.chestInches ?? (input.chestCm !== undefined ? input.chestCm / 2.54 : undefined);

  if (chest !== undefined) {
    const target = chest + EASE_INCHES[fit] + (input.preferLoose ? 2 : 0);
    const i = c.chest.inches.findIndex((cell) => upper(cell) >= target);
    if (i === -1) {
      return { fit, size: null, chart, reason: `A ${chest.toFixed(1)}" chest is larger than the biggest ${fit} size (${c.sizes.at(-1)}, ${c.chest.inches.at(-1)}" garment chest). Suggest another fit or contact support on WhatsApp.` };
    }
    const fitNote = fit === 'oversized' ? 'leaves room for the dropped-shoulder, boxy oversized look' : 'sits close without clinging';
    return {
      fit,
      size: c.sizes[i]!,
      chart,
      reason: `For a ${chest.toFixed(1)}" body chest, ${c.sizes[i]} (${c.chest.inches[i]}" garment chest) ${fitNote}.${input.preferLoose ? ' Sized up for a looser feel, as asked.' : ''}`,
    };
  }

  if (input.usualSize) {
    const usual = input.usualSize.trim().toUpperCase().replace(/^2XL$/, 'XXL');
    let idx = ORDER.indexOf(usual);
    if (idx === -1) return { fit, size: null, chart, reason: `"${input.usualSize}" is not a size we recognise. Ask for their chest measurement instead.` };
    if (input.preferLoose) idx += 1;
    const pick = ORDER[idx];
    if (!pick || !c.sizes.includes(pick)) {
      const range = `${c.sizes[0]}–${c.sizes.at(-1)}`;
      return { fit, size: null, chart, reason: `This fit comes in ${range}, so ${pick ?? usual} is not available. Compare their chest measurement with the chart.` };
    }
    const note =
      fit === 'oversized'
        ? 'Oversized tees are already cut big, so take your usual size for the relaxed look'
        : 'Regular fit and polos are true to size, so take your usual size';
    return { fit, size: pick, chart, reason: `${note}${input.preferLoose ? '; sized up once for a looser feel, as asked' : ''}.` };
  }

  return { fit, size: null, chart, reason: 'Give a body chest measurement or the size usually worn to get a recommendation.' };
}
