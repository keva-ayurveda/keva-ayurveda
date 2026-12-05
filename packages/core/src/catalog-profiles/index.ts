import { generic, type CatalogProfile } from '../catalog-profile';
import { apparel } from './apparel';
import { beauty } from './beauty';
import { furniture } from './furniture';
import { health } from './health';
import { jewellery } from './jewellery';

export const PROFILES: Record<string, CatalogProfile> = { generic, apparel, jewellery, furniture, beauty, health };

/**
 * Resolve the active profile from a preset id plus optional JSON overrides. Overrides replace whole
 * top-level fields (an `options` array replaces the preset's axes) so a client can reshape a preset
 * without editing engine code. Bad input falls back to the preset rather than failing boot.
 */
export function resolveCatalogProfile(presetId?: string, overrideJson?: string): CatalogProfile {
  const base = PROFILES[(presetId ?? '').trim().toLowerCase()] ?? generic;
  if (!overrideJson?.trim()) return base;
  try {
    const o = JSON.parse(overrideJson) as Partial<CatalogProfile>;
    const options = Array.isArray(o.options) && o.options.length
      ? o.options.slice(0, 3).map((a) => ({ name: String(a.name), suggestions: a.suggestions ?? [], swatch: a.swatch, defaultValue: a.defaultValue }))
      : base.options;
    return { ...base, ...o, options, defaults: { ...base.defaults, ...(o.defaults ?? {}) }, id: o.id ?? base.id };
  } catch {
    return base;
  }
}
