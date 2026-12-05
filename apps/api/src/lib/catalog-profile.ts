import { resolveCatalogProfile } from '@store/core';

/**
 * The store's catalogue vocabulary (option axis names, suggestions, product types, attributes).
 * CATALOG_PROFILE picks a preset (generic | apparel | jewellery | furniture | beauty);
 * CATALOG_PROFILE_JSON overrides parts of it. See packages/core/src/catalog-profile.ts.
 */
export const catalogProfile = resolveCatalogProfile(process.env.CATALOG_PROFILE, process.env.CATALOG_PROFILE_JSON);
