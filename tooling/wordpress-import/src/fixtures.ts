/** Small hand-written snapshot for the unit tests. */
import type { WpPost, WpSnapshot } from './types';

export function post(over: Partial<WpPost> & { id: number; slug: string }): WpPost {
  return {
    link: `https://www.example.com/2026/10/03/${over.slug}/`,
    date: '2026-10-03T06:30:00',
    dateGmt: '2026-10-03T01:00:00',
    modifiedGmt: '2026-10-04T02:00:00',
    titleRendered: 'A Doctor&#8217;s Guide',
    contentRendered: '<p>Hello world</p>',
    excerptRendered: '<p>Short &amp; sweet [&hellip;]</p>\n',
    featuredMedia: 0,
    categories: [1],
    tags: [],
    yoast: { title: 'A Doctor&#8217;s Guide - Example', description: null, ogImage: null, articleSection: null, keywords: null },
    ...over,
  };
}

export function snapshot(posts: WpPost[]): WpSnapshot {
  return {
    version: 1,
    source: { url: 'https://www.example.com/', fetchedAt: '2026-12-06T00:00:00.000Z' },
    posts,
    categories: [
      { id: 1, slug: 'uncategorized', name: 'Uncategorized', count: 5 },
      { id: 10, slug: 'recipes', name: 'Recipes', count: 2 },
      { id: 24, slug: 'costs-insurance', name: 'Costs &amp; Insurance', count: 1 },
      { id: 30, slug: 'empty', name: 'Empty', count: 0 },
    ],
    tags: [
      { id: 100, slug: 'liver', name: 'Liver', count: 1 },
      { id: 101, slug: 'migraines-headaches', name: 'Migraines &amp; Headaches', count: 1 },
      { id: 102, slug: 'unused', name: 'Unused', count: 0 },
    ],
    media: [
      {
        id: 500,
        sourceUrl: 'https://www.example.com/wp-content/uploads/2026/10/cover.png',
        altText: ' Cover alt ',
        mimeType: 'image/png',
        width: 1200,
        height: 630,
        filesize: 40_000,
        sizes: [],
      },
    ],
  };
}
