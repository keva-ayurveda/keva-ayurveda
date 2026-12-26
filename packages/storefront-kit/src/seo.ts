import sanitize from 'sanitize-html';

/**
 * Text helpers for SEO and safe rendering of admin-authored HTML. Framework-free.
 */

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&nbsp;': ' ',
};

const ALLOWED_TAGS = [
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'del',
  'h2', 'h3', 'ul', 'ol', 'li', 'a', 'blockquote', 'pre', 'code', 'span', 'img', 'hr',
];
const ALLOWED_ATTR = ['href', 'target', 'rel', 'src', 'alt', 'title'];

/**
 * Sanitise admin-authored HTML (the admin's rich-text editor) before rendering it on a public
 * page: a small allowlist of formatting tags, and only http/https/mailto/tel URLs. No `style` or `class`:
 * either could lay a link over the whole page.
 */
export function sanitizeHtml(html: string): string {
  return sanitize(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: { '*': ALLOWED_ATTR },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    // `//evil.com` inherits the page scheme and reads as relative; refuse it.
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: attribs.target === '_blank' ? { ...attribs, rel: 'noopener noreferrer' } : attribs,
      }),
    },
  });
}

/** Tags that end a line when rendered; sanitising would otherwise glue words across them. */
const BLOCK_BOUNDARY =
  /<\/?(?:p|div|br|li|ul|ol|h[1-6]|blockquote|pre|tr|td|th|section|article|figure|hr)\b[^>]*>/gi;

/** Flatten HTML to a single line of plain text, clipped at a word boundary (for meta descriptions). */
export function htmlToText(html: string, max = 160): string {
  const text = sanitize(html.replace(BLOCK_BOUNDARY, ' '), { allowedTags: [], allowedAttributes: {} })
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= max) return text;
  const clipped = text.slice(0, max - 1);
  const lastSpace = clipped.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? clipped.slice(0, lastSpace) : clipped).trimEnd()}…`;
}

const BULLETS = /[✔✓✅•◦▪●■►▶→]+/g;

/**
 * Product copy is often authored as bullet lists with tick marks. Flattened to text that becomes a
 * run-on string of symbols. This turns it into sentences, once, for everything that needs prose
 * (meta description, structured data, feeds).
 */
export function plainProductText(html: string | null | undefined, max = 1000): string {
  if (!html) return '';
  const marked = html.replace(/<\/(li|p|h[1-6]|div)>/gi, (m) => `§§${m}`);
  const text = htmlToText(marked, 20000)
    .replace(/§§/g, '. ')
    .replace(BULLETS, '. ')
    .replace(/([.!?:;])\s*\.(?=\s|$)/g, '$1')
    .replace(/\s*\.\s*(\.\s*)+/g, '. ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([.,;:])/g, '$1')
    .replace(/^[.\s]+/, '')
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  return cut.slice(0, Math.max(cut.lastIndexOf('. ') + 1, cut.lastIndexOf(' '))).trim();
}

/**
 * Drop a leading brand name from a product title for the `<title>` tag, when the site's title
 * template already appends the brand. Returns the input unchanged if stripping would leave nothing.
 */
export function titleWithoutBrand(title: string, brandName?: string): string {
  if (!brandName) return title;
  const escaped = brandName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stripped = title.replace(new RegExp(`^\\s*${escaped}\\b[\\s–—|·-]*`, 'i'), '').trim();
  return stripped || title;
}

/** Alt text that is a real description, never a filename like "image_05.webp". */
export function productImageAlt(
  alt: string | null | undefined,
  title: string,
  colour: string | null | undefined,
  index: number,
  total: number,
  brandName?: string,
): string {
  const a = (alt ?? '').trim();
  const looksLikeFile =
    /\.(webp|jpe?g|png|gif|avif)$/i.test(a) || /^(img|image|photo|dsc|screenshot)[\s_-]*\d*$/i.test(a);
  if (a && !looksLikeFile) return a;
  const name = titleWithoutBrand(title, brandName);
  // Don't say "Maroon in Maroon" when the product name already carries the colour.
  const addColour = colour && !name.toLowerCase().includes(colour.toLowerCase());
  return `${name}${addColour ? ` in ${colour}` : ''} — photo ${index + 1}${total > 1 ? ` of ${total}` : ''}`;
}

const rupees = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;

export interface MetaDescriptionOptions {
  /** Brand to strip from the product name. */
  brandName?: string;
  /** Pull a short highlight (material, spec, capacity) out of the product copy to place after the name; return null for none. */
  highlight?: (plainText: string) => string | null;
  /** Label for the second option axis in the sentence, e.g. "Colours", "Finishes" (default "Options"). */
  optionLabel?: string;
  /** Closing sentence, e.g. "Free shipping & COD across India." Omitted when blank. */
  closing?: string;
  /** Character budget (default 155). */
  max?: number;
}

/**
 * One distinct, readable meta description per product: what it is, an optional highlight, the
 * options, the price and the store's closing promise. Optional parts are dropped from the back until it fits;
 * the name sentence is always kept.
 */
export function productMetaDescription(
  p: {
    title: string;
    description: string | null;
    variants: { priceAmount: number; option2: string | null }[];
  },
  opts: MetaDescriptionOptions = {},
): string {
  const max = opts.max ?? 155;
  const name = titleWithoutBrand(p.title, opts.brandName);
  const fabric = opts.highlight?.(plainProductText(p.description, 4000)) ?? null;
  const colours = Array.from(new Set(p.variants.map((v) => v.option2).filter(Boolean))) as string[];
  const prices = p.variants.map((v) => v.priceAmount).filter((n) => n > 0);
  const from = prices.length ? Math.min(...prices) : 0;

  const parts: string[] = [`${name}${fabric ? ` in ${fabric}` : ''}.`];
  if (colours.length) parts.push(`${opts.optionLabel ?? 'Options'}: ${colours.slice(0, 3).join(', ')}.`);
  if (from) parts.push(`${prices.length > 1 && Math.max(...prices) !== from ? 'From ' : ''}${rupees(from)}.`);
  if (opts.closing) parts.push(opts.closing);

  let out = parts.join(' ');
  while (out.length > max && parts.length > 2) {
    parts.splice(parts.length - 2, 1);
    out = parts.join(' ');
  }
  return out.length > max + 3 ? `${out.slice(0, max).trim()}…` : out;
}
