/**
 * Pure comparison of an old (WordPress) page against its new page. Facts in, findings out.
 */
import type { ArticleFacts, H1Fact, Heading, PageFacts } from './extract';

/**
 * fail      a difference that must be fixed before launch
 * expected  a difference the migration plan intends (the new canonical, a body h1 demoted to h2)
 * info      worth reading, never fails the run
 */
export type Severity = 'fail' | 'expected' | 'info';

export interface Finding {
  field: string;
  severity: Severity;
  message: string;
  old?: string;
  new?: string;
}

export interface CompareContext {
  /** The URL the old page was finally served from (after WordPress's own redirects). */
  oldUrl: string;
  /** New site origin, e.g. https://staging.example.com */
  newOrigin: string;
  /** New path from the redirect file, e.g. /blog/my-post */
  newPath: string;
  /** `X-Robots-Tag` response header of the new page, if any. */
  newRobotsHeader?: string | null;
}

export const WORD_COUNT_TOLERANCE = 0.02;

const show = (v: string | null | undefined): string => (v === null || v === undefined ? '(absent)' : v);
const showList = (v: string[] | null): string => (v === null ? '(absent)' : JSON.stringify(v));
const sameList = (a: string[] | null, b: string[] | null): boolean =>
  a === null || b === null ? a === b : a.length === b.length && a.every((x, i) => x === b[i]);

/** True when both strings are the same moment, whatever the notation (`+00:00`, `Z`, milliseconds). */
export function sameInstant(a: string, b: string): boolean {
  if (a === b) return true;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  return Number.isFinite(ta) && ta === tb;
}

/** "Post title - Site name" → "Post title". Returns the input when there is no separator. */
export function stripSiteSuffix(title: string): string {
  const m = /^(.*\S)\s+[-|–—]\s+[^-|–—]+$/.exec(title);
  return m ? m[1]! : title;
}

export interface TitleH1Choice {
  text: string | null;
  /** How it was chosen; shown in the report. */
  how: 'matched-title' | 'only-h1-outside-body' | 'only-h1' | 'ambiguous' | 'none';
}

/**
 * WordPress pages can hold several h1s (the theme's title plus h1s typed into the post body).
 * The post title is the h1 whose text equals the schema headline, og:title or <title> (with or without the
 * " - Site name" suffix). Failing that, the only h1 outside the body container.
 */
export function pickTitleH1(page: PageFacts): TitleH1Choice {
  const h1s: H1Fact[] = page.h1;
  if (h1s.length === 0) return { text: null, how: 'none' };
  const candidates = new Set<string>();
  for (const c of [page.jsonLd.article?.headline, page.og.title, page.title]) {
    if (!c) continue;
    candidates.add(c);
    candidates.add(stripSiteSuffix(c));
  }
  const matched = [...new Set(h1s.filter((h) => candidates.has(h.text)).map((h) => h.text))];
  if (matched.length === 1) return { text: matched[0]!, how: 'matched-title' };
  if (matched.length > 1) return { text: null, how: 'ambiguous' };
  const outside = h1s.filter((h) => !h.inBody);
  if (outside.length === 1) return { text: outside[0]!.text, how: 'only-h1-outside-body' };
  if (h1s.length === 1) return { text: h1s[0]!.text, how: 'only-h1' };
  return { text: null, how: 'ambiguous' };
}

const outlineLine = (h: Heading): string => `h${h.level} ${h.text}`;

function compareOutline(oldOutline: Heading[], newOutline: Heading[], out: Finding[]): void {
  const n = Math.max(oldOutline.length, newOutline.length);
  let demoted = 0;
  for (let i = 0; i < n; i++) {
    const o = oldOutline[i];
    const w = newOutline[i];
    if (!o || !w || o.text !== w.text) {
      out.push({
        field: 'body.outline',
        severity: 'fail',
        message: `heading outline differs at position ${i + 1} (old has ${oldOutline.length} headings, new has ${newOutline.length})`,
        old: o ? outlineLine(o) : '(none)',
        new: w ? outlineLine(w) : '(none)',
      });
      return;
    }
    if (o.level === w.level) continue;
    if (o.level === 1 && w.level === 2) {
      demoted++;
      continue;
    }
    out.push({
      field: 'body.outline',
      severity: 'fail',
      message: `heading level changed at position ${i + 1}`,
      old: outlineLine(o),
      new: outlineLine(w),
    });
    return;
  }
  if (demoted > 0) {
    out.push({
      field: 'body.outline',
      severity: 'expected',
      message: `${demoted} h1 heading(s) inside the old body are h2 on the new page (a page keeps one h1: its title)`,
    });
  }
}

function compareArticle(o: ArticleFacts | null, w: ArticleFacts | null, out: Finding[]): void {
  if (!o && !w) return;
  if (!o || !w) {
    out.push({
      field: 'jsonld.article',
      severity: o ? 'fail' : 'info',
      message: o ? 'new page has no Article node in its JSON-LD' : 'old page has no Article node; new page has one',
    });
    return;
  }
  const exact = (field: string, a: string | null, b: string | null): void => {
    if (a !== b) out.push({ field, severity: 'fail', message: `${field} differs`, old: show(a), new: show(b) });
  };
  exact('jsonld.article.headline', o.headline, w.headline);
  if (o.datePublished === null || w.datePublished === null) {
    exact('jsonld.article.datePublished', o.datePublished, w.datePublished);
  } else if (!sameInstant(o.datePublished, w.datePublished)) {
    exact('jsonld.article.datePublished', o.datePublished, w.datePublished);
  }
  if (!sameList(o.authorNames, w.authorNames)) {
    out.push({
      field: 'jsonld.article.author',
      severity: 'fail',
      message: 'Article author name differs',
      old: showList(o.authorNames),
      new: showList(w.authorNames),
    });
  }
  for (const key of ['keywords', 'articleSection'] as const) {
    if (!sameList(o[key], w[key])) {
      out.push({
        field: `jsonld.article.${key}`,
        severity: 'fail',
        message: `Article ${key} differs (same items in the same order are required; absent on both is fine)`,
        old: showList(o[key]),
        new: showList(w[key]),
      });
    }
  }
}

export function comparePages(oldPage: PageFacts, newPage: PageFacts, ctx: CompareContext): Finding[] {
  const out: Finding[] = [];
  const exact = (field: string, a: string | null, b: string | null, label = field): void => {
    if (a !== b) out.push({ field, severity: 'fail', message: `${label} differs`, old: show(a), new: show(b) });
  };

  // <title>
  exact('title', oldPage.title, newPage.title, '<title>');
  if (newPage.titleCount > 1) {
    out.push({ field: 'title', severity: 'fail', message: `new page has ${newPage.titleCount} <title> elements` });
  }

  // meta description: exact; absent on both is fine
  exact('meta.description', oldPage.metaDescription, newPage.metaDescription, 'meta description');

  // robots
  const headerDirectives = (ctx.newRobotsHeader ?? '').toLowerCase().split(',').map((d) => d.trim()).filter(Boolean);
  const blocking = [...newPage.robots, ...headerDirectives].filter((d) => d === 'noindex' || d === 'none');
  if (blocking.length > 0) {
    out.push({
      field: 'robots',
      severity: 'fail',
      message: 'new page is blocked from indexing (noindex / none in robots meta or X-Robots-Tag)',
      old: oldPage.robots.join(', ') || '(absent)',
      new: [newPage.robots.join(', '), ctx.newRobotsHeader ? `X-Robots-Tag: ${ctx.newRobotsHeader}` : '']
        .filter(Boolean)
        .join(' · '),
    });
  } else if ([...oldPage.robots].sort().join(',') !== [...newPage.robots].sort().join(',')) {
    out.push({
      field: 'robots',
      severity: 'info',
      message: 'robots meta directives differ (neither blocks indexing)',
      old: oldPage.robots.join(', ') || '(absent)',
      new: newPage.robots.join(', ') || '(absent)',
    });
  }
  if (oldPage.robots.includes('noindex')) {
    out.push({ field: 'robots', severity: 'info', message: 'old page is itself noindex: it has no ranking to keep' });
  }

  // canonical
  const expectedCanonical = `${ctx.newOrigin}${ctx.newPath}`;
  if (oldPage.canonical !== ctx.oldUrl) {
    out.push({
      field: 'canonical',
      severity: 'info',
      message: 'old canonical is not the old URL',
      old: show(oldPage.canonical),
      new: ctx.oldUrl,
    });
  }
  if (!/^\/blog\/[^/?#]+$/.test(ctx.newPath)) {
    out.push({
      field: 'canonical',
      severity: 'fail',
      message: `redirect target ${ctx.newPath} is not of the form /blog/<slug>`,
      old: show(oldPage.canonical),
      new: show(newPage.canonical),
    });
  } else if (newPage.canonical !== expectedCanonical) {
    out.push({
      field: 'canonical',
      severity: 'fail',
      message: `new canonical must be exactly ${expectedCanonical}`,
      old: show(oldPage.canonical),
      new: show(newPage.canonical),
    });
  } else {
    out.push({
      field: 'canonical',
      severity: 'expected',
      message: 'canonical moves to the new URL',
      old: show(oldPage.canonical),
      new: show(newPage.canonical),
    });
  }
  if (newPage.canonicalCount > 1) {
    out.push({ field: 'canonical', severity: 'fail', message: `new page has ${newPage.canonicalCount} canonical links` });
  }

  // h1
  const titleH1 = pickTitleH1(oldPage);
  const oldH1List = oldPage.h1.map((h) => h.text).join(' | ') || '(none)';
  const newH1List = newPage.h1.map((h) => h.text).join(' | ') || '(none)';
  if (titleH1.how === 'ambiguous') {
    out.push({
      field: 'h1',
      severity: 'info',
      message: `old page has ${oldPage.h1.length} h1s and none (or several) match the title; cannot tell which is the post title`,
      old: oldH1List,
    });
  } else if (titleH1.how === 'only-h1-outside-body' || titleH1.how === 'only-h1') {
    out.push({
      field: 'h1',
      severity: 'info',
      message: 'old h1 does not equal the schema headline, og:title or <title>; used the only candidate',
      old: show(titleH1.text),
    });
  }
  if (newPage.h1.length !== 1) {
    out.push({
      field: 'h1',
      severity: 'fail',
      message: `new page must have exactly one h1, found ${newPage.h1.length}`,
      old: show(titleH1.text),
      new: newH1List,
    });
  } else {
    const newH1 = newPage.h1[0]!.text;
    const ok = titleH1.text !== null ? newH1 === titleH1.text : oldPage.h1.some((h) => h.text === newH1);
    if (!ok) {
      out.push({
        field: 'h1',
        severity: 'fail',
        message: 'h1 text differs from the old post title',
        old: titleH1.text ?? oldH1List,
        new: newH1,
      });
    }
  }

  // body
  const ob = oldPage.body;
  const nb = newPage.body;
  if (ob.selector === null || nb.selector === null) {
    out.push({
      field: 'body',
      severity: 'fail',
      message: `article body container not found on the ${ob.selector === null ? 'old' : 'new'} page`,
      old: show(ob.selector),
      new: show(nb.selector),
    });
  } else {
    if (nb.selector !== '[data-blog-body]') {
      out.push({
        field: 'body',
        severity: 'info',
        message:
          `new page has no [data-blog-body]; used ${nb.selector} instead` +
          (nb.selector.startsWith('.') ? '' : ', which may also hold the title, date or related posts'),
      });
    }
    compareOutline(ob.outline, nb.outline, out);

    const drift = Math.abs(nb.wordCount - ob.wordCount) / Math.max(ob.wordCount, 1);
    if (drift > WORD_COUNT_TOLERANCE) {
      out.push({
        field: 'body.wordCount',
        severity: 'fail',
        message: `visible word count differs by ${(drift * 100).toFixed(1)}% (limit ${WORD_COUNT_TOLERANCE * 100}%)`,
        old: String(ob.wordCount),
        new: String(nb.wordCount),
      });
    }
    if (ob.tables !== nb.tables) {
      out.push({
        field: 'body.tables',
        severity: 'fail',
        message: 'number of tables in the body differs',
        old: String(ob.tables),
        new: String(nb.tables),
      });
    }
    if (ob.images.length !== nb.images.length) {
      out.push({
        field: 'body.images',
        severity: 'fail',
        message: 'number of images in the body differs',
        old: String(ob.images.length),
        new: String(nb.images.length),
      });
    } else {
      const missing: number[] = [];
      ob.images.forEach((img, i) => {
        if (img.alt && !nb.images[i]?.alt) missing.push(i + 1);
      });
      if (missing.length > 0) {
        const first = missing[0]! - 1;
        out.push({
          field: 'body.images.alt',
          severity: 'fail',
          message: `${missing.length} body image(s) lost their alt text (image no. ${missing.join(', ')})`,
          old: `alt="${ob.images[first]?.alt ?? ''}"`,
          new: `alt="${nb.images[first]?.alt ?? ''}" src=${nb.images[first]?.src ?? ''}`,
        });
      }
    }
  }

  // Open Graph
  exact('og:title', oldPage.og.title, newPage.og.title);
  exact('og:description', oldPage.og.description, newPage.og.description);
  exact('og:type', oldPage.og.type, newPage.og.type);
  const op = oldPage.og.publishedTime;
  const np = newPage.og.publishedTime;
  if (op === null || np === null ? op !== np : !sameInstant(op, np)) {
    exact('article:published_time', op, np);
  }

  // JSON-LD
  for (const err of newPage.jsonLd.errors) {
    out.push({ field: 'jsonld', severity: 'fail', message: `new page has invalid JSON-LD (${err})` });
  }
  for (const err of oldPage.jsonLd.errors) {
    out.push({ field: 'jsonld', severity: 'info', message: `old page has invalid JSON-LD (${err})` });
  }
  // Every top-level type of the old page must exist on the new page, top-level or nested (an author written
  // inline inside the Article is as good as a separate Person node).
  const missingTypes = oldPage.jsonLd.types.filter((t) => !newPage.jsonLd.allTypes.includes(t));
  const addedTypes = newPage.jsonLd.types.filter((t) => !oldPage.jsonLd.allTypes.includes(t));
  if (missingTypes.length > 0) {
    out.push({
      field: 'jsonld.types',
      severity: 'fail',
      message: `structured-data types missing on the new page: ${missingTypes.join(', ')}`,
      old: oldPage.jsonLd.types.join(', ') || '(none)',
      new: newPage.jsonLd.types.join(', ') || '(none)',
    });
  }
  if (addedTypes.length > 0) {
    out.push({
      field: 'jsonld.types',
      severity: 'info',
      message: `new page adds structured-data types: ${addedTypes.join(', ')}`,
    });
  }
  compareArticle(oldPage.jsonLd.article, newPage.jsonLd.article, out);

  return out;
}

export const hasFailure = (findings: Finding[]): boolean => findings.some((f) => f.severity === 'fail');
