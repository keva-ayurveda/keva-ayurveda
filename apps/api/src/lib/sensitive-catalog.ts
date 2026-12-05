/**
 * Whether this store's product names reveal something about the customer's health.
 *
 * On an Ayurveda clinic's catalogue "Diabetes Care Churna" in an email preview, a Meta event or
 * a URL is a disclosure of a medical condition. When this is true, anything that leaves our own
 * systems (Meta Conversions API, transactional email bodies) carries counts and totals instead
 * of product names, handles or page paths.
 *
 *   SENSITIVE_CATALOG   true | false   explicit switch; wins when set
 *   CATALOG_PROFILE     health         turns it on by default (read as in ./catalog-profile.ts)
 *
 * Read from the environment like every other per-store setting, so the engine stays
 * industry-neutral: no code path names an industry, only this flag.
 */
function resolve(explicit: string | undefined, profile: string | undefined): boolean {
  const flag = explicit?.trim().toLowerCase();
  if (flag === 'true' || flag === '1') return true;
  if (flag === 'false' || flag === '0') return false;
  return profile?.trim().toLowerCase() === 'health';
}

export const sensitiveCatalog = resolve(process.env.SENSITIVE_CATALOG, process.env.CATALOG_PROFILE);
