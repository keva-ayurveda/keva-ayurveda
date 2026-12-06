/**
 * Small HTML helpers for the SEO checks. This is NOT a general HTML parser: it tokenises tags well enough to
 * read the handful of fields the checks compare (title, meta, link, headings, JSON-LD, one body container).
 * Fetched HTML is treated purely as data: nothing here executes or follows anything found in a page.
 */

export interface Tag {
  /** Lower-cased tag name. */
  name: string;
  closing: boolean;
  selfClosing: boolean;
  /** Raw attribute source, as written. */
  rawAttrs: string;
  /** Offset of `<`. */
  start: number;
  /** Offset just after `>`. */
  end: number;
}

export interface Doc {
  html: string;
  tags: Tag[];
}

export interface Element {
  tag: Tag;
  attrs: Record<string, string>;
  inner: string;
  /** Offset of the element's first character in the document it was found in. */
  start: number;
  /** Offset just after the element's closing tag. */
  end: number;
}

const TAG_SOURCE = '<!--[\\s\\S]*?-->|<(\\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:"[^"]*"|\'[^\']*\'|[^\'">])*)>';

/** Elements whose content is text, not markup: a `<h1>` inside a script must not count as a heading. */
const RAW_TEXT = new Set(['script', 'style', 'textarea', 'title']);

const VOID = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

/** Tags that do not break a word: `<strong>A</strong>yurveda` is one word. Every other tag counts as a space. */
const INLINE = new Set([
  'a', 'abbr', 'b', 'bdi', 'bdo', 'cite', 'code', 'del', 'dfn', 'em', 'font', 'i', 'ins', 'kbd', 'mark', 'q', 's',
  'samp', 'small', 'span', 'strong', 'sub', 'sup', 'time', 'u', 'var',
]);

/** Elements whose content is never visible text. */
const INVISIBLE = ['script', 'style', 'noscript', 'template', 'svg', 'textarea', 'select', 'iframe'];

export function parseDoc(html: string): Doc {
  const tags: Tag[] = [];
  const re = new RegExp(TAG_SOURCE, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const rawName = m[2];
    if (rawName === undefined) continue; // comment
    const name = rawName.toLowerCase();
    const closing = m[1] === '/';
    const rawAttrs = m[3] ?? '';
    tags.push({
      name,
      closing,
      selfClosing: !closing && /\/\s*$/.test(rawAttrs),
      rawAttrs,
      start: m.index,
      end: re.lastIndex,
    });
    if (!closing && RAW_TEXT.has(name)) {
      const closeRe = new RegExp(`</${name}\\s*>`, 'gi');
      closeRe.lastIndex = re.lastIndex;
      const c = closeRe.exec(html);
      if (!c) break; // unterminated raw-text element: nothing after it is markup
      tags.push({ name, closing: true, selfClosing: false, rawAttrs: '', start: c.index, end: closeRe.lastIndex });
      re.lastIndex = closeRe.lastIndex;
    }
  }
  return { html, tags };
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–',
  mdash: '—', lsquo: '‘', rsquo: '’', sbquo: '‚', ldquo: '“', rdquo: '”',
  bdquo: '„', laquo: '«', raquo: '»', copy: '©', reg: '®', trade: '™',
  deg: '°', plusmn: '±', times: '×', divide: '÷', middot: '·', bull: '•',
  rarr: '→', larr: '←', uarr: '↑', darr: '↓', frac12: '½', frac14: '¼',
  frac34: '¾', micro: 'µ', para: '¶', sect: '§', euro: '€', pound: '£',
  cent: '¢', yen: '¥', prime: '′', Prime: '″', le: '≤', ge: '≥', ne: '≠',
  asymp: '≈', minus: '−', shy: '­', zwj: '‍', zwnj: '‌', ensp: ' ',
  emsp: ' ', thinsp: ' ', eacute: 'é', egrave: 'è', aacute: 'á', agrave: 'à',
  iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü', ouml: 'ö',
  auml: 'ä', ccedil: 'ç',
};

/** Decodes numeric and the common named character references. Unknown names are left as written. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#[xX][0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g, (whole, body: string) => {
    if (body.startsWith('#')) {
      const hex = body[1] === 'x' || body[1] === 'X';
      const code = Number.parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return whole;
      try {
        return String.fromCodePoint(code);
      } catch {
        return whole;
      }
    }
    return Object.hasOwn(NAMED_ENTITIES, body) ? NAMED_ENTITIES[body]! : whole;
  });
}

/** Collapses every run of whitespace (including non-breaking spaces) to one space, trims, and applies NFC. */
export function normaliseText(text: string): string {
  return text.normalize('NFC').replace(/\s+/g, ' ').trim();
}

export function parseAttrs(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = Object.create(null) as Record<string, string>;
  const re = /([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawAttrs))) {
    const name = (m[1] ?? '').toLowerCase();
    if (!name || name in attrs) continue; // first occurrence wins, as in browsers
    attrs[name] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  }
  return attrs;
}

export function hasClass(attrs: Record<string, string>, className: string): boolean {
  return (attrs['class'] ?? '').split(/\s+/).includes(className);
}

/**
 * Every element called `name` (optionally filtered), in document order, nested ones included.
 * An element with no closing tag runs to the end of the document.
 */
export function findElements(
  doc: Doc,
  name: string,
  predicate?: (attrs: Record<string, string>) => boolean,
): Element[] {
  const out: Element[] = [];
  const { tags, html } = doc;
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i]!;
    if (tag.closing || tag.name !== name) continue;
    const attrs = parseAttrs(tag.rawAttrs);
    if (predicate && !predicate(attrs)) continue;
    if (VOID.has(name) || tag.selfClosing) {
      out.push({ tag, attrs, inner: '', start: tag.start, end: tag.end });
      continue;
    }
    let depth = 1;
    let innerEnd = html.length;
    let end = html.length;
    for (let j = i + 1; j < tags.length; j++) {
      const t = tags[j]!;
      if (t.name !== name || t.selfClosing) continue;
      depth += t.closing ? -1 : 1;
      if (depth === 0) {
        innerEnd = t.start;
        end = t.end;
        break;
      }
    }
    out.push({ tag, attrs, inner: html.slice(tag.end, innerEnd), start: tag.start, end });
  }
  return out;
}

/** First element of any tag name whose attributes satisfy the predicate. */
export function findFirstByAttrs(doc: Doc, predicate: (attrs: Record<string, string>) => boolean): Element | null {
  for (const tag of doc.tags) {
    if (tag.closing || !tag.rawAttrs.trim()) continue;
    if (!predicate(parseAttrs(tag.rawAttrs))) continue;
    const match = findElements(doc, tag.name).find((el) => el.tag === tag);
    if (match) return match;
  }
  return null;
}

/** Removes elements that never contribute visible text, and comments. */
export function stripInvisible(html: string): string {
  let out = html.replace(/<!--[\s\S]*?-->/g, ' ');
  for (const name of INVISIBLE) {
    out = out.replace(new RegExp(`<${name}\\b[^>]*>[\\s\\S]*?</${name}\\s*>`, 'gi'), ' ');
  }
  return out;
}

/**
 * Visible text of an HTML fragment: invisible elements dropped, inline tags removed without adding a space,
 * all other tags turned into a space, entities decoded, whitespace collapsed.
 * It cannot see CSS, so text hidden with `display:none` or a screen-reader-only class still counts.
 */
export function visibleText(html: string): string {
  const stripped = stripInvisible(html).replace(new RegExp(TAG_SOURCE, 'g'), (whole, _slash, name?: string) => {
    if (name === undefined) return ' ';
    return INLINE.has(name.toLowerCase()) ? '' : ' ';
  });
  return normaliseText(decodeEntities(stripped));
}

/** Words are whitespace-separated tokens holding at least one letter or digit, so a lone emoji or dash is not one. */
export function countWords(text: string): number {
  let n = 0;
  for (const token of text.split(/\s+/)) {
    if (/[\p{L}\p{N}]/u.test(token)) n++;
  }
  return n;
}
