import type { SupabaseClient } from '@supabase/supabase-js';
import { plainProductText, titleWithoutBrand } from './seo';

/* eslint-disable @typescript-eslint/no-explicit-any */

const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    // XML 1.0 forbids most control characters; a stray one makes the whole feed unparseable.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

const tag = (name: string, value: unknown) =>
  value === undefined || value === null || value === '' ? '' : `      <g:${name}>${esc(value)}</g:${name}>\n`;

export interface FeedConfig {
  db: SupabaseClient;
  brandName: string;
  siteUrl: string;
  channelDescription: string;
  currency: string;
  country: string;
  /** Resolve a storage path to a public URL (api.mediaUrl). */
  mediaUrl: (path: string) => string | null;
  /** variantId → buyable, or null when unknown (treated as in stock). */
  stock: Record<string, boolean> | null;
  /** Shipping price in major units for the feed's <g:shipping>; default 0. */
  shippingPrice?: number;
  /** Google product taxonomy string; omit to leave the field out. */
  googleProductCategory?: string;
  defaultProductType?: string;
  gender?: string;
  ageGroup?: string;
}

/**
 * Google Merchant Center product feed (RSS 2.0 + g: namespace): one <item> per variant, grouped by
 * `item_group_id`. Meta's catalogue import reads the same format. Availability uses the same stock
 * lookup as the product-page markup so feed and page cannot disagree.
 */
export async function buildGoogleFeed(c: FeedConfig): Promise<string> {
  const { data } = await c.db
    .from('products')
    .select(
      'id,handle,title,description,product_type,variants(id,sku,price_amount,option1,option2,option3,is_active,position),product_media(storage_path,color,position)',
    )
    .eq('status', 'active')
    .limit(1000);

  const money = (paise: number) => `${(paise / 100).toFixed(2)} ${c.currency}`;
  const items: string[] = [];

  for (const p of (data ?? []) as any[]) {
    const url = `${c.siteUrl.replace(/\/+$/, '')}/products/${p.handle}`;
    const name = titleWithoutBrand(String(p.title ?? '').replace(/\s+/g, ' ').trim(), c.brandName);
    const description = plainProductText(p.description, 4900) || name;
    const media = ((p.product_media ?? []) as any[])
      .slice()
      .sort((a, b) => a.position - b.position)
      .map((m) => ({ url: c.mediaUrl(m.storage_path), color: (m.color as string | null) ?? null }))
      .filter((m): m is { url: string; color: string | null } => !!m.url);
    if (!media.length) continue; // Merchant Center rejects an item with no image.

    const variants = ((p.variants ?? []) as any[])
      .filter((v) => v.is_active && v.price_amount > 0)
      .sort((a, b) => a.position - b.position);

    for (const v of variants) {
      const colour: string | null = v.option2 ?? null;
      const own = colour ? media.filter((m) => m.color && m.color.toLowerCase() === colour.toLowerCase()) : [];
      const [main, ...rest] = own.length ? own : media;
      const inStock = c.stock ? c.stock[v.id] === true : true;

      items.push(
        '    <item>\n' +
          tag('id', v.sku || v.id) +
          tag('item_group_id', p.handle) +
          tag('title', `${name}${colour ? ` — ${colour}` : ''}${v.option1 ? ` (${v.option1})` : ''}`.slice(0, 150)) +
          tag('description', description) +
          tag('link', url) +
          tag('image_link', main!.url) +
          rest.slice(0, 9).map((m) => tag('additional_image_link', m.url)).join('') +
          tag('availability', inStock ? 'in stock' : 'out of stock') +
          tag('price', money(v.price_amount)) +
          tag('condition', 'new') +
          tag('brand', c.brandName) +
          tag('identifier_exists', 'no') +
          tag('google_product_category', c.googleProductCategory) +
          tag('product_type', p.product_type ?? c.defaultProductType) +
          tag('gender', c.gender) +
          tag('age_group', c.ageGroup) +
          tag('color', colour) +
          tag('size', v.option1) +
          tag('material', v.option3) +
          '      <g:shipping>\n' +
          `        <g:country>${esc(c.country)}</g:country>\n` +
          '        <g:service>Standard</g:service>\n' +
          `        <g:price>${((c.shippingPrice ?? 0)).toFixed(2)} ${c.currency}</g:price>\n` +
          '      </g:shipping>\n' +
          '    </item>\n',
      );
    }
  }

  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n' +
    '  <channel>\n' +
    `    <title>${esc(c.brandName)}</title>\n` +
    `    <link>${esc(c.siteUrl)}</link>\n` +
    `    <description>${esc(c.channelDescription)}</description>\n` +
    items.join('') +
    '  </channel>\n' +
    '</rss>\n'
  );
}
