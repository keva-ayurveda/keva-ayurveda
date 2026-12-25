/**
 * Shared shell for every transactional email (Backend §11).
 *
 * Built as inline-styled tables because email clients strip <style> blocks and ignore modern CSS.
 * Every interpolated value must be escaped: product titles, addresses and names are all
 * customer-controlled and land inside HTML.
 *
 * One shell, not one per template — otherwise a brand change means editing five near-identical
 * files and the fifth one gets missed.
 */
import { brand, siteHost } from '../brand';
import { sensitiveCatalog } from '../sensitive-catalog';

export const BRAND = {
  ink: brand.colors.ink,
  soft: '#57534E',
  faint: '#8B8580',
  accent: brand.colors.accent,
  bg: brand.colors.bg,
  sand: '#F1ECE3',
  line: '#E7E5E4',
  success: '#3F7D5A',
  danger: '#B3261E',
};

/**
 * Public-facing brand links. Deliberately NOT derived from APP_BASE_URL: that points at localhost
 * in development, and a mail opened in a real inbox must still reach the live site and load a real
 * logo. The logo has to be a public https URL because Gmail proxies remote images and strips
 * data: URIs, so inlining it as base64 renders nothing for most customers.
 */
export const SITE_URL = brand.siteUrl;
export const LOGO_URL = brand.logoUrl;
const SITE_LABEL = siteHost;

export function esc(v: unknown): string {
  return String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

export interface Address {
  name?: string;
  line1?: string;
  line2?: string | null;
  city?: string;
  state?: string;
  pincode?: string;
  phone?: string;
}

export interface Line {
  productTitle: string;
  variantTitle: string | null;
  quantity: number;
  totalAmount: number;
}

/** Section wrapper. Every block in the shell is its own table row so Outlook keeps the spacing. */
export function row(inner: string, padding = '26px 36px 0'): string {
  return `<tr><td style="padding:${padding}">${inner}</td></tr>`;
}

export function eyebrow(text: string, color = BRAND.accent): string {
  return `<div style="font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:${color};font-weight:700">${esc(text)}</div>`;
}

export function heading(text: string): string {
  return `<h1 style="font-family:Georgia,'Times New Roman',serif;font-size:27px;line-height:1.2;color:${BRAND.ink};margin:10px 0 6px;font-weight:600">${esc(text)}</h1>`;
}

/** Body copy. `html` is pre-built markup, so callers escape their own interpolations. */
export function paragraph(html: string): string {
  return `<p style="font-size:14.5px;line-height:1.6;color:${BRAND.soft};margin:0">${html}</p>`;
}

export function strong(text: string): string {
  return `<b style="color:${BRAND.ink}">${esc(text)}</b>`;
}

export function cta(label: string, href: string): string {
  return `<a href="${esc(href)}" style="display:inline-block;background:${BRAND.ink};color:#FFFFFF;text-decoration:none;font-size:12.5px;font-weight:700;letter-spacing:.09em;text-transform:uppercase;padding:15px 34px;border-radius:999px">${esc(label)}</a>`;
}

/** Tinted panel used for addresses, tracking details and refund summaries. */
export function infoCard(label: string, bodyHtml: string): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.sand};border-radius:10px">
       <tr><td style="padding:18px 20px">
         <div style="font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:${BRAND.faint};font-weight:700;margin-bottom:7px">${esc(label)}</div>
         <div style="font-size:14px;line-height:1.65;color:${BRAND.ink}">${bodyHtml}</div>
       </td></tr>
     </table>`;
}

export function addressHtml(addr: Address): string {
  return [
    addr.name,
    [addr.line1, addr.line2].filter(Boolean).join(', '),
    `${addr.city ?? ''}, ${addr.state ?? ''} — ${addr.pincode ?? ''}`,
    addr.phone,
  ]
    .filter(Boolean)
    .map((l) => esc(l))
    .join('<br>');
}

export function addressText(addr: Address): string[] {
  return [
    `  ${addr.name ?? ''}`,
    `  ${[addr.line1, addr.line2].filter(Boolean).join(', ')}`,
    `  ${addr.city ?? ''}, ${addr.state ?? ''} - ${addr.pincode ?? ''}`,
    `  ${addr.phone ?? ''}`,
  ];
}

const itemCount = (items: Line[]) => items.reduce((n, i) => n + i.quantity, 0);
const countLabel = (n: number) => (n === 1 ? '1 item' : `${n} items`);

/**
 * Line-item table. `money` is injected so this file stays free of currency concerns.
 *
 * Sensitive catalogue: one summary row — item count and the lines' total — instead of product
 * names. An order email is read on lock screens, in shared inboxes and in notification previews;
 * "Diabetes Care Churna ×2" there discloses a condition. The customer can see the lines on the
 * order page after signing in. Every template goes through here, so none can forget the rule.
 */
export function itemsTable(items: Line[], money: (paise: number) => string): string {
  if (sensitiveCatalog) {
    const total = items.reduce((n, i) => n + i.totalAmount, 0);
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr>
        <td style="padding:12px 0;border-bottom:1px solid ${BRAND.line};font-size:14px;color:${BRAND.ink}">${esc(countLabel(itemCount(items)))}</td>
        <td style="padding:12px 0;border-bottom:1px solid ${BRAND.line};font-size:14px;color:${BRAND.ink};text-align:right;white-space:nowrap">${esc(money(total))}</td>
      </tr></table>`;
  }
  const rows = items
    .map(
      (i) => `
      <tr>
        <td style="padding:12px 0;border-bottom:1px solid ${BRAND.line};font-size:14px;color:${BRAND.ink}">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td>
              ${esc(i.productTitle)}
              ${i.variantTitle ? `<div style="color:${BRAND.faint};font-size:12.5px;margin-top:2px">${esc(i.variantTitle)}</div>` : ''}
            </td>
          </tr></table>
        </td>
        <td style="padding:12px 0;border-bottom:1px solid ${BRAND.line};font-size:14px;color:${BRAND.soft};text-align:center;white-space:nowrap">×${i.quantity}</td>
        <td style="padding:12px 0;border-bottom:1px solid ${BRAND.line};font-size:14px;color:${BRAND.ink};text-align:right;white-space:nowrap">${esc(money(i.totalAmount))}</td>
      </tr>`,
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>`;
}

/**
 * Plain-text twin of itemsTable, with the same sensitive-catalogue rule. `money` adds each
 * line's amount; omit it for templates whose text body lists products without prices.
 */
export function itemsText(items: Line[], money?: (paise: number) => string): string[] {
  if (sensitiveCatalog) {
    const total = money ? ` — ${money(items.reduce((n, i) => n + i.totalAmount, 0))}` : '';
    return [`  ${countLabel(itemCount(items))}${total}`];
  }
  return items.map(
    (i) =>
      `  ${i.quantity}× ${i.productTitle}${i.variantTitle ? ` (${i.variantTitle})` : ''}` +
      (money ? ` — ${money(i.totalAmount)}` : ''),
  );
}

export function totalRow(
  label: string,
  value: string,
  opts: { bold?: boolean; color?: string } = {},
): string {
  const size = opts.bold ? '15px' : '13.5px';
  const weight = opts.bold ? 'font-weight:700;padding-top:12px' : '';
  return `
      <tr>
        <td style="padding:5px 0;font-size:${size};color:${opts.color ?? BRAND.soft};${weight}">${esc(label)}</td>
        <td style="padding:5px 0;font-size:${size};color:${opts.color ?? BRAND.ink};text-align:right;white-space:nowrap;${weight}">${esc(value)}</td>
      </tr>`;
}

export interface ShellOptions {
  title: string;
  /** Inbox preview line. Hidden in the body, so it can repeat the subject's key fact. */
  preheader: string;
  /** Pre-built <tr> rows for the body. */
  body: string;
  /** Extra line above the standard footer copy. */
  footerNote?: string;
}

/**
 * Wrap body rows in the branded card. Header carries the logo and wordmark, both linked to the
 * site; footer carries the reply invitation and the site link.
 */
export function shell(opts: ShellOptions): string {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(opts.title)}</title>
</head>
<body style="margin:0;padding:0;background:${BRAND.bg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<!-- Preheader: shown in the inbox preview, hidden in the body. -->
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(opts.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BRAND.bg};padding:32px 16px">
 <tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#FFFFFF;border:1px solid ${BRAND.line};border-radius:14px;overflow:hidden">

   <tr><td style="padding:32px 36px 0;text-align:center">
     <!-- width/height as attributes, not just CSS: Outlook ignores CSS sizing on images. Many
          clients block remote images by default, so the alt text and the wordmark below both
          have to carry the brand on their own. -->
     <a href="${esc(SITE_URL)}" style="text-decoration:none">
       ${LOGO_URL ? `<img src="${esc(LOGO_URL)}" width="${brand.logoSize.width}" height="${brand.logoSize.height}" alt="${esc(brand.name)}"
            style="display:block;margin:0 auto ${brand.logoHasName ? 0 : 12}px;border:0;outline:none;width:${brand.logoSize.width}px;height:${brand.logoSize.height}px">` : ''}
       ${LOGO_URL && brand.logoHasName ? '' : `<span style="font-family:Georgia,'Times New Roman',serif;font-size:22px;letter-spacing:.22em;color:${BRAND.ink};font-weight:600">${esc(brand.name.toUpperCase())}</span>`}
     </a>
   </td></tr>

${opts.body}

   <tr><td style="padding:26px 36px 34px;text-align:center">
     <p style="font-size:12.5px;line-height:1.65;color:${BRAND.faint};margin:0 0 14px">
       ${opts.footerNote ? `${esc(opts.footerNote)}<br>` : ''}Questions? Just reply to this email.${brand.emailTagline ? `<br>
       ${esc(brand.emailTagline)}` : ''}
     </p>
     <a href="${esc(SITE_URL)}" style="font-size:12.5px;font-weight:600;color:${BRAND.accent};text-decoration:none">${esc(SITE_LABEL)}</a>
   </td></tr>

  </table>
 </td></tr>
</table>
</body></html>`;
}

/** Standard sign-off for the plain-text alternative. */
export function textFooter(): string[] {
  return ['', 'Questions? Just reply to this email.', [brand.name, brand.emailTagline].filter(Boolean).join(' · '), SITE_URL];
}
