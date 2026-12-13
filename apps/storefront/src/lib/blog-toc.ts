/*
 * Makes a post's table of contents work. Some posts were pasted in with contents links that point at
 * another site (only the "#section" part is meaningful) and with headings that carry no id.
 * Every <h2>/<h3> gets an id, and a link that has a "#..." part and whose text is exactly a heading's
 * text is pointed at that heading on this page. Other links are left alone.
 * `html` must already be sanitised.
 */
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&#8217;|&rsquo;/g, "'")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const slugify = (text: string) =>
  text
    .replace(/&[a-z0-9#]+;/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "section";

/** Text for React to print: tags out, the entities WordPress writes turned back into characters. */
const plainText = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

export type PostTocEntry = { id: string; text: string };

/** Fewer sections than this and a contents box is only clutter. */
const MIN_TOC_ENTRIES = 3;

/**
 * The post's HTML with working anchors, plus its table of contents: one entry per <h2>, built from the
 * post itself, so every post (old or new) gets one with nothing for the author to do.
 * A contents list the author wrote by hand (a list of in-page links only, with its heading or bold title) is taken
 * out of the HTML, so the page does not show two. `toc` is empty for a post with too few sections.
 */
export function buildPostToc(html: string): { html: string; toc: PostTocEntry[] } {
  const linked = linkPostToc(html).replace(
    /(?:<h[2-4]\b[^>]*>(?:(?!<\/h[2-4]>)[\s\S])*<\/h[2-4]>|<p\b[^>]*>\s*<(?:strong|b)>(?:(?!<\/p>)[\s\S])*<\/(?:strong|b)>\s*<\/p>)?\s*<(ol|ul)\b[^>]*>(?:\s*<li\b[^>]*>\s*<a href="#[^"]+">(?:(?!<\/a>)[\s\S])*<\/a>\s*<\/li>)+\s*<\/\1>\s*/i,
    "",
  );
  const toc = [...linked.matchAll(/<h2\b[^>]*\sid="([^"]+)"[^>]*>([\s\S]*?)<\/h2>/gi)]
    .map((m) => ({ id: m[1] ?? "", text: plainText(m[2] ?? "") }))
    .filter((e) => e.id && e.text);
  return toc.length >= MIN_TOC_ENTRIES ? { html: linked, toc } : { html: linkPostToc(html), toc: [] };
}

export function linkPostToc(html: string): string {
  const used = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  const idByText = new Map<string, string>();

  const withIds = html.replace(/<(h[23])\b([^>]*)>([\s\S]*?)<\/\1>/gi, (whole, tag: string, attrs: string, inner: string) => {
    const text = textOf(inner);
    if (!text) return whole;
    let id = /\sid="([^"]+)"/.exec(attrs)?.[1];
    if (!id) {
      const base = slugify(text);
      id = base;
      for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
    }
    if (!idByText.has(text)) idByText.set(text, id);
    return /\sid="/.test(attrs) ? whole : `<${tag}${attrs} id="${id}">${inner}</${tag}>`;
  });

  return withIds.replace(/<a\b([^>]*?)\shref="([^"]*#[^"]*)"([^>]*)>([\s\S]*?)<\/a>/gi, (whole, _pre: string, href: string, _post: string, inner: string) => {
    const hash = href.slice(href.lastIndexOf("#") + 1);
    // already a working in-page link
    if (href.startsWith("#") && used.has(hash)) return whole;
    const id = idByText.get(textOf(inner));
    // a new plain link: the old one's target/rel were for an outside page
    return id ? `<a href="#${id}">${inner}</a>` : whole;
  });
}
