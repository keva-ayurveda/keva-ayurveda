import sanitize from 'sanitize-html';

/*
 * Kept apart from blog.ts: the API client imports that file, and browser code imports the API client,
 * so the sanitiser must not ride along with it.
 */

const ARTICLE_TAGS = [
  'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'del', 'sub', 'sup', 'mark', 'small',
  'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'a', 'blockquote', 'pre', 'code', 'span', 'div',
  'img', 'figure', 'figcaption', 'hr',
  'table', 'caption', 'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
];

const TEXT_ALIGN = /(?:^|;)\s*text-align\s*:\s*(left|right|center|justify)\s*(?:;|$)/i;

/** An element's id is also a property of `window`, so these would stand in for a script's global. */
const RESERVED_IDS = new Set(['posthog', 'gtag', 'fbq', 'datalayer', 'razorpay']);

/**
 * Inline styles are dropped, except text alignment (imported posts use it in tables), which is kept
 * as `data-align` for the page's stylesheet. Done by hand because sanitize-html's own style filter
 * runs PostCSS, which calls Math.random(), and Next refuses that while prerendering a page.
 */
function alignOnly(attribs: Record<string, string>): Record<string, string> {
  const { style, ...rest } = attribs;
  if (rest.id && RESERVED_IDS.has(rest.id.toLowerCase())) delete rest.id;
  delete rest['data-align'];
  const align = style ? TEXT_ALIGN.exec(style)?.[1]?.toLowerCase() : undefined;
  return align ? { ...rest, 'data-align': align } : rest;
}

/**
 * Second pass over a post body before it is rendered. The API already sanitises on save; this keeps
 * the page safe if a row was edited by hand. Wider than `sanitizeHtml` (tables, figures, h4–h6)
 * because posts are long-form. An `<h1>` becomes an `<h2>`: the page title is the only h1.
 */
export function sanitizeArticleHtml(html: string): string {
  return sanitize(html, {
    allowedTags: ARTICLE_TAGS,
    allowedAttributes: {
      '*': ['id', 'title', 'data-align'],
      a: ['href', 'target', 'rel'],
      img: ['src', 'srcset', 'sizes', 'alt', 'width', 'height', 'loading', 'decoding'],
      th: ['colspan', 'rowspan', 'scope'],
      td: ['colspan', 'rowspan'],
      col: ['span'],
      ol: ['start', 'reversed', 'type'],
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    transformTags: {
      '*': (tagName, attribs) => ({ tagName, attribs: alignOnly(attribs) }),
      h1: () => ({ tagName: 'h2', attribs: {} }),
      a: (tagName, attribs) => ({
        tagName,
        attribs: attribs.target === '_blank' ? { ...alignOnly(attribs), rel: 'noopener noreferrer' } : alignOnly(attribs),
      }),
      img: (tagName, attribs) => ({
        tagName,
        attribs: { ...alignOnly(attribs), loading: attribs.loading ?? 'lazy', decoding: 'async' },
      }),
    },
  });
}
