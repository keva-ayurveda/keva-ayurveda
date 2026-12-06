/**
 * Pure extractors: HTML string in, plain facts out. No network, no file access.
 */
import {
  type Doc,
  type Element,
  countWords,
  decodeEntities,
  findElements,
  findFirstByAttrs,
  hasClass,
  normaliseText,
  parseDoc,
  visibleText,
} from './html';

export interface Heading {
  level: number;
  text: string;
}

export interface BodyImage {
  src: string;
  /** null when the attribute is missing; '' when present but empty. */
  alt: string | null;
}

export interface BodyFacts {
  /** Which rule found the container, e.g. `[data-blog-body]`. null when none matched. */
  selector: string | null;
  /** h1–h3 inside the container, in order. Body h1s are kept so a demotion to h2 can be recognised. */
  outline: Heading[];
  wordCount: number;
  tables: number;
  images: BodyImage[];
}

export interface H1Fact {
  text: string;
  inBody: boolean;
}

export interface ArticleFacts {
  type: string;
  headline: string | null;
  datePublished: string | null;
  authorNames: string[];
  /** null when the field is absent. A single string becomes a one-item list. */
  keywords: string[] | null;
  articleSection: string[] | null;
}

export interface JsonLdFacts {
  blocks: number;
  /** One message per block that is not valid JSON. */
  errors: string[];
  /** Sorted, unique @type values of the top-level nodes (with @graph flattened). */
  types: string[];
  /** The same plus the types of nodes nested inside them (an inline author `Person`, a `ListItem`). */
  allTypes: string[];
  article: ArticleFacts | null;
}

export interface PageFacts {
  title: string | null;
  titleCount: number;
  metaDescription: string | null;
  /** Lower-cased directives from every `<meta name="robots">` and `<meta name="googlebot">`. */
  robots: string[];
  canonical: string | null;
  canonicalCount: number;
  h1: H1Fact[];
  body: BodyFacts;
  og: {
    title: string | null;
    description: string | null;
    type: string | null;
    publishedTime: string | null;
  };
  jsonLd: JsonLdFacts;
}

interface Range {
  start: number;
  end: number;
}

const inside = (pos: number, ranges: Range[]): boolean => ranges.some((r) => pos >= r.start && pos < r.end);

/** Markup inside these is not part of the rendered page (or, for svg, has its own `<title>`). */
function inertRanges(doc: Doc): Range[] {
  return ['noscript', 'template', 'svg'].flatMap((name) => findElements(doc, name));
}

function metaContent(doc: Doc, inert: Range[], key: 'name' | 'property', value: string): string[] {
  return findElements(doc, 'meta', (a) => (a[key] ?? '').toLowerCase() === value)
    .filter((el) => !inside(el.start, inert))
    .map((el) => normaliseText(el.attrs['content'] ?? ''));
}

/** Open Graph tags are `property=` by the spec, but some sites write `name=`; accept both. */
function ogContent(doc: Doc, inert: Range[], property: string): string | null {
  const values = [...metaContent(doc, inert, 'property', property), ...metaContent(doc, inert, 'name', property)];
  return values[0] ?? null;
}

/**
 * The article body container. The same ordered list is tried on the old and the new page; the first rule that
 * matches wins.
 *
 *  1. `[data-blog-body]`                          the new storefront template (add this attribute to the element
 *                                                 that wraps exactly the post body HTML, nothing else)
 *  2. `.elementor-widget-theme-post-content`      the live WordPress theme (Elementor "Post Content" widget)
 *  3. `.entry-content`                            classic WordPress themes
 *  4. `.wp-block-post-content`                    WordPress block themes
 *  5. the `<article>` with the most words         fallback; on the live WordPress pages `<article>` is a
 *                                                 related-post card, which is why rules 2-4 come first
 *  6. `<main>`                                    last resort
 */
export const BODY_SELECTORS = [
  '[data-blog-body]',
  '.elementor-widget-theme-post-content',
  '.entry-content',
  '.wp-block-post-content',
  'article (largest)',
  'main',
] as const;

export function findBody(doc: Doc): { selector: string; element: Element } | null {
  const byAttr = findFirstByAttrs(doc, (a) => 'data-blog-body' in a);
  if (byAttr) return { selector: BODY_SELECTORS[0], element: byAttr };

  for (const [selector, className] of [
    [BODY_SELECTORS[1], 'elementor-widget-theme-post-content'],
    [BODY_SELECTORS[2], 'entry-content'],
    [BODY_SELECTORS[3], 'wp-block-post-content'],
  ] as const) {
    const el = findFirstByAttrs(doc, (a) => hasClass(a, className));
    if (el) return { selector, element: el };
  }

  const articles = findElements(doc, 'article');
  if (articles.length > 0) {
    let best = articles[0]!;
    let bestWords = -1;
    for (const el of articles) {
      const words = countWords(visibleText(el.inner));
      if (words > bestWords) {
        best = el;
        bestWords = words;
      }
    }
    return { selector: BODY_SELECTORS[4], element: best };
  }

  const main = findElements(doc, 'main')[0];
  if (main) return { selector: BODY_SELECTORS[5], element: main };
  return null;
}

export function extractBody(bodyHtml: string, selector: string | null): BodyFacts {
  const doc = parseDoc(bodyHtml);
  const inert = inertRanges(doc);
  const outline: (Heading & { start: number })[] = [];
  for (const level of [1, 2, 3]) {
    for (const el of findElements(doc, `h${level}`)) {
      if (inside(el.start, inert)) continue;
      outline.push({ level, text: visibleText(el.inner), start: el.start });
    }
  }
  outline.sort((a, b) => a.start - b.start);

  const images = findElements(doc, 'img')
    .filter((el) => !inside(el.start, inert))
    .map((el) => ({
      src: el.attrs['src'] ?? el.attrs['data-src'] ?? '',
      alt: 'alt' in el.attrs ? normaliseText(el.attrs['alt'] ?? '') : null,
    }));

  return {
    selector,
    outline: outline.map(({ level, text }) => ({ level, text })),
    wordCount: countWords(visibleText(bodyHtml)),
    tables: findElements(doc, 'table').filter((el) => !inside(el.start, inert)).length,
    images,
  };
}

type JsonObject = Record<string, unknown>;

const isObject = (v: unknown): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Every node of a JSON-LD value: arrays and `@graph` are flattened; nested property values are not. */
export function flattenJsonLd(value: unknown): JsonObject[] {
  if (Array.isArray(value)) return value.flatMap(flattenJsonLd);
  if (!isObject(value)) return [];
  const graph = value['@graph'];
  if (graph === undefined) return [value];
  const rest = Object.keys(value).some((k) => k !== '@graph' && k !== '@context') && value['@type'] !== undefined;
  return [...(rest ? [value] : []), ...flattenJsonLd(graph)];
}

const typesOf = (node: JsonObject): string[] => {
  const t = node['@type'];
  if (typeof t === 'string') return [t];
  if (Array.isArray(t)) return t.filter((x): x is string => typeof x === 'string');
  return [];
};

function collectTypes(value: unknown, into: Set<string>): void {
  if (Array.isArray(value)) {
    for (const v of value) collectTypes(v, into);
  } else if (isObject(value)) {
    for (const t of typesOf(value)) into.add(t);
    for (const v of Object.values(value)) collectTypes(v, into);
  }
}

const cleanString = (v: unknown): string | null =>
  typeof v === 'string' ? normaliseText(decodeEntities(v)) : typeof v === 'number' ? String(v) : null;

function stringList(v: unknown): string[] | null {
  if (v === undefined || v === null) return null;
  const items = Array.isArray(v) ? v : [v];
  return items.map(cleanString).filter((s): s is string => s !== null);
}

const ARTICLE_TYPE = /^(?:[A-Za-z]*Article|BlogPosting)$/;

export function extractJsonLd(blocks: string[]): JsonLdFacts {
  const errors: string[] = [];
  const nodes: JsonObject[] = [];
  blocks.forEach((raw, i) => {
    try {
      nodes.push(...flattenJsonLd(JSON.parse(raw.trim())));
    } catch (err) {
      errors.push(`block ${i + 1}: ${err instanceof Error ? err.message : String(err)}`);
    }
  });

  const types = [...new Set(nodes.flatMap(typesOf))].sort();
  const all = new Set<string>();
  collectTypes(nodes, all);
  const allTypes = [...all].sort();
  const byId = new Map<string, JsonObject>();
  for (const node of nodes) {
    const id = node['@id'];
    if (typeof id === 'string' && typesOf(node).length > 0) byId.set(id, node);
  }

  const articleNode = nodes.find((n) => typesOf(n).some((t) => ARTICLE_TYPE.test(t)));
  let article: ArticleFacts | null = null;
  if (articleNode) {
    const authorRaw = articleNode['author'];
    const authors = authorRaw === undefined || authorRaw === null ? [] : Array.isArray(authorRaw) ? authorRaw : [authorRaw];
    const authorNames = authors
      .map((a) => {
        if (typeof a === 'string') return cleanString(a);
        if (!isObject(a)) return null;
        const direct = cleanString(a['name']);
        if (direct !== null) return direct;
        const id = a['@id'];
        return typeof id === 'string' ? cleanString(byId.get(id)?.['name']) : null;
      })
      .filter((s): s is string => s !== null);
    article = {
      type: typesOf(articleNode).find((t) => ARTICLE_TYPE.test(t)) ?? 'Article',
      headline: cleanString(articleNode['headline']),
      datePublished: cleanString(articleNode['datePublished']),
      authorNames,
      keywords: stringList(articleNode['keywords']),
      articleSection: stringList(articleNode['articleSection']),
    };
  }
  return { blocks: blocks.length, errors, types, allTypes, article };
}

export function extractPage(html: string): PageFacts {
  const doc = parseDoc(html);
  const inert = inertRanges(doc);

  const titles = findElements(doc, 'title').filter((el) => !inside(el.start, inert));
  const canonicals = findElements(doc, 'link', (a) => (a['rel'] ?? '').toLowerCase().split(/\s+/).includes('canonical'))
    .filter((el) => !inside(el.start, inert))
    .map((el) => (el.attrs['href'] ?? '').trim());

  const robots = [...metaContent(doc, inert, 'name', 'robots'), ...metaContent(doc, inert, 'name', 'googlebot')]
    .flatMap((content) => content.toLowerCase().split(','))
    .map((d) => d.trim())
    .filter(Boolean);

  const found = findBody(doc);
  const bodyRange: Range[] = found ? [found.element] : [];
  const h1 = findElements(doc, 'h1')
    .filter((el) => !inside(el.start, inert))
    .map((el) => ({ text: visibleText(el.inner), inBody: inside(el.start, bodyRange) }));

  const ldBlocks = findElements(doc, 'script', (a) => (a['type'] ?? '').toLowerCase().includes('application/ld+json'))
    .filter((el) => !inside(el.start, inert))
    .map((el) => el.inner);

  const firstTitle = titles[0];
  return {
    title: firstTitle ? normaliseText(decodeEntities(firstTitle.inner)) : null,
    titleCount: titles.length,
    metaDescription: metaContent(doc, inert, 'name', 'description')[0] ?? null,
    robots,
    canonical: canonicals[0] ?? null,
    canonicalCount: canonicals.length,
    h1,
    body: extractBody(found ? found.element.inner : '', found ? found.selector : null),
    og: {
      title: ogContent(doc, inert, 'og:title'),
      description: ogContent(doc, inert, 'og:description'),
      type: ogContent(doc, inert, 'og:type'),
      publishedTime: ogContent(doc, inert, 'article:published_time'),
    },
    jsonLd: extractJsonLd(ldBlocks),
  };
}
