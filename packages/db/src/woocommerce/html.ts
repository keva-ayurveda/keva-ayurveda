/**
 * HTML clean-up for imported product copy. Dependency-free allowlist sanitiser: the output keeps
 * a small set of formatting tags and attributes, closes what it opens, and drops everything else.
 *
 * Removed with their content: script, style, iframe, object, embed, form controls, svg, math and
 * similar. Removed attributes: every event handler (`on*`), style, class, id, data-*. URLs: links
 * keep http(s), mailto, tel and relative targets; images keep absolute http(s) sources only, so
 * javascript:, vbscript: and data: URLs never survive (also when entity- or whitespace-obfuscated).
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  hellip: '…',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  deg: '°',
  times: '×',
  divide: '÷',
  plusmn: '±',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  sect: '§',
  para: '¶',
  laquo: '«',
  raquo: '»',
  prime: '′',
  Prime: '″',
  micro: 'µ',
};

/** Decode HTML entities (named subset, decimal and hex). Unknown names are left as written. */
export function decodeEntities(input: string): string {
  return input.replace(/&(#\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);/gi, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '';
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[body] ?? whole;
  });
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Text between tags: keep valid entities, escape bare ampersands and `>`. */
function escapeText(text: string): string {
  return text.replace(/&(?!#\d+;|#x[0-9a-f]+;|[a-z][a-z0-9]*;)/gi, '&amp;').replace(/>/g, '&gt;');
}

/** Elements removed together with everything inside them. */
const DROP_WITH_CONTENT = new Set([
  'script',
  'style',
  'iframe',
  'frameset',
  'object',
  'applet',
  'noscript',
  'noembed',
  'template',
  'svg',
  'math',
  'form',
  'textarea',
  'select',
  'button',
  'head',
  'title',
  'canvas',
  'video',
  'audio',
  'map',
  'xmp',
  'plaintext',
]);

/** Allowed tags and the attributes each keeps. */
const ALLOWED: Record<string, readonly string[]> = {
  p: [],
  br: [],
  hr: [],
  strong: [],
  b: [],
  em: [],
  i: [],
  u: [],
  s: [],
  del: [],
  ins: [],
  mark: [],
  small: [],
  sub: [],
  sup: [],
  code: [],
  pre: [],
  blockquote: [],
  q: [],
  ul: [],
  ol: [],
  li: [],
  dl: [],
  dt: [],
  dd: [],
  h2: [],
  h3: [],
  h4: [],
  h5: [],
  h6: [],
  a: ['href', 'title'],
  img: ['src', 'alt', 'width', 'height'],
  table: [],
  caption: [],
  thead: [],
  tbody: [],
  tfoot: [],
  tr: [],
  th: ['colspan', 'rowspan', 'scope'],
  td: ['colspan', 'rowspan'],
  figure: [],
  figcaption: [],
  div: [],
  span: [],
};

const VOID = new Set(['br', 'hr', 'img']);

/** Page-builder and media shortcodes WordPress leaves in raw content. */
const SHORTCODE_NAMES = new Set(['caption', 'gallery', 'embed', 'video', 'audio', 'playlist', 'wp_caption']);

function stripShortcodes(input: string): string {
  return input.replace(/\[\/?([a-z][a-z0-9_-]*)(?:\s[^\]]*)?\/?\]/gi, (whole, name: string) => {
    const n = name.toLowerCase();
    return n.includes('_') || SHORTCODE_NAMES.has(n) ? '' : whole;
  });
}

/**
 * Normalise a URL for the scheme check: decode entities, drop whitespace and control characters
 * browsers ignore inside a scheme (`jav&#x09;ascript:` is still javascript:).
 */
function compactUrl(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return decodeEntities(raw).replace(/[\u0000- \u007f-\u009f]/g, '');
}

/** The URL as written, entities decoded, control characters and outer whitespace removed. */
function tidyUrl(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return decodeEntities(raw).replace(/[\u0000-\u001f\u007f-\u009f]/g, '').trim();
}

/** Link target, or null when its scheme is not http(s), mailto or tel. Relative URLs pass. */
export function safeLinkUrl(raw: string): string | null {
  const check = compactUrl(raw);
  if (!check) return null;
  const url = tidyUrl(raw);
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(check);
  if (!scheme) {
    // Relative: path, query or fragment. A scheme-relative `//host` is treated as https.
    return check.startsWith('//') ? `https:${url}` : url;
  }
  const s = scheme[1]!.toLowerCase();
  return s === 'http' || s === 'https' || s === 'mailto' || s === 'tel' ? url : null;
}

/** Absolute http(s) image URL, or null. */
export function safeImageUrl(raw: string): string | null {
  const check = compactUrl(raw);
  const url = tidyUrl(raw);
  if (check.startsWith('//')) return `https:${url}`;
  return /^https?:\/\//i.test(check) ? url : null;
}

const ATTR_RE = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

/** Elements that may carry an `id` when anchors are kept: the targets of in-page links. */
const ANCHOR_TAGS = new Set(['h2', 'h3', 'h4', 'h5', 'h6', 'div', 'p', 'li', 'span', 'figure', 'table']);
const ANCHOR_ID = /^[A-Za-z][A-Za-z0-9_-]{0,79}$/;

export interface SanitizeOptions {
  /**
   * Keep `id` on headings and blocks so in-page links (`href="#section"`) still land, and keep a
   * `<section id>` as a `<div id>`. Off by default. Long articles with a table of contents need it.
   */
  anchors?: boolean;
}

function cleanAttributes(tag: string, raw: string, anchors = false): string | null {
  const allowed = ALLOWED[tag] ?? [];
  const kept: string[] = [];
  let href: string | null = null;
  let src: string | null = null;
  ATTR_RE.lastIndex = 0;
  for (let m = ATTR_RE.exec(raw); m; m = ATTR_RE.exec(raw)) {
    const name = m[1]!.toLowerCase();
    const value = m[2] ?? m[3] ?? m[4] ?? '';
    if (anchors && name === 'id' && ANCHOR_TAGS.has(tag)) {
      if (ANCHOR_ID.test(value.trim()) && !kept.some((k) => k.startsWith('id='))) kept.push(`id="${value.trim()}"`);
      continue;
    }
    if (!allowed.includes(name)) continue;
    if (name === 'href') {
      href = safeLinkUrl(value);
      if (href) kept.push(`href="${escapeAttr(href)}"`);
    } else if (name === 'src') {
      src = safeImageUrl(value);
      if (src) kept.push(`src="${escapeAttr(src)}"`);
    } else if (name === 'width' || name === 'height' || name === 'colspan' || name === 'rowspan') {
      if (/^\d{1,4}$/.test(value.trim())) kept.push(`${name}="${value.trim()}"`);
    } else if (name === 'scope') {
      const v = value.trim().toLowerCase();
      if (['row', 'col', 'rowgroup', 'colgroup'].includes(v)) kept.push(`scope="${v}"`);
    } else {
      // title, alt: plain text.
      kept.push(`${name}="${escapeAttr(decodeEntities(value))}"`);
    }
  }
  // A link without a safe target and an image without a safe source are dropped.
  if (tag === 'a' && !href) return null;
  if (tag === 'img' && !src) return null;
  return kept.length ? ` ${kept.join(' ')}` : '';
}

const TAG_RE = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/y;

/**
 * Sanitise product or category HTML to the allowlist. Returns null when nothing readable is left.
 * `h1` becomes `h2` (the page owns the h1).
 */
export function sanitizeHtml(input: string | null | undefined, options: SanitizeOptions = {}): string | null {
  if (!input || typeof input !== 'string') return null;
  const html = stripShortcodes(
    input
      .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
      .replace(/<!\[CDATA\[[\s\S]*?(?:\]\]>|$)/g, '')
      .replace(/<![^>]*>/g, '')
      .replace(/<\?[\s\S]*?(?:\?>|$)/g, ''),
  );

  let out = '';
  const open: string[] = [];
  let skip: { tag: string; depth: number } | null = null;
  let i = 0;

  while (i < html.length) {
    const lt = html.indexOf('<', i);
    const text = html.slice(i, lt === -1 ? html.length : lt);
    if (!skip && text) out += escapeText(text);
    if (lt === -1) break;

    TAG_RE.lastIndex = lt;
    const m = TAG_RE.exec(html);
    if (!m) {
      // A lone '<' (or an unterminated tag): keep it as text.
      if (!skip) out += '&lt;';
      i = lt + 1;
      continue;
    }
    i = TAG_RE.lastIndex;
    const closing = m[1] === '/';
    let tag = m[2]!.toLowerCase();

    if (skip) {
      if (tag === skip.tag) skip.depth += closing ? -1 : 1;
      if (skip.depth <= 0) skip = null;
      continue;
    }
    if (DROP_WITH_CONTENT.has(tag)) {
      if (!closing && !/\/\s*$/.test(m[3] ?? '')) skip = { tag, depth: 1 };
      continue;
    }
    if (tag === 'h1') tag = 'h2';
    if (options.anchors && tag === 'section') tag = 'div';
    if (!(tag in ALLOWED)) continue;

    if (closing) {
      const at = open.lastIndexOf(tag);
      if (at === -1) continue;
      while (open.length > at) out += `</${open.pop()}>`;
      continue;
    }
    const attrs = cleanAttributes(tag, m[3] ?? '', options.anchors);
    if (attrs === null) continue;
    out += `<${tag}${attrs}>`;
    if (!VOID.has(tag)) open.push(tag);
  }
  while (open.length) out += `</${open.pop()}>`;

  const cleaned = out
    .replace(/<(p|div|span|strong|b|em|i|li)>(?:\s|&nbsp;|&#160;| |<br>)*<\/\1>/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return plainText(cleaned) || /<img\b/.test(cleaned) ? cleaned : null;
}

/** Text content of an HTML fragment, entities decoded and whitespace collapsed. */
export function plainText(input: string | null | undefined): string {
  if (!input || typeof input !== 'string') return '';
  let s = input.replace(/<!--[\s\S]*?(?:-->|$)/g, '');
  for (const tag of ['script', 'style', 'iframe', 'noscript', 'template', 'svg', 'math', 'object']) {
    s = s.replace(new RegExp(`<${tag}\\b[\\s\\S]*?(?:<\\/${tag}\\s*>|$)`, 'gi'), ' ');
  }
  s = s.replace(/<(?:br|\/p|\/li|\/h[1-6]|\/div|\/tr)\b[^>]*>/gi, ' ').replace(/<[^>]*>/g, '');
  return decodeEntities(stripShortcodes(s)).replace(/[\s ]+/g, ' ').trim();
}

/** Plain-text excerpt of at most `max` characters, cut at a word boundary. */
export function excerpt(text: string, max = 160): string | null {
  const t = text.trim();
  if (!t) return null;
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.–-]+$/, '')}…`;
}
