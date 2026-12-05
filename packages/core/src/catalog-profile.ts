/**
 * Catalogue profile: the vocabulary a store's product editor uses. The database is industry-neutral
 * (a product has up to three variant option axes, `option1..3`, named per product); a profile only
 * decides what those axes are called and which suggestions, types and attributes the admin offers.
 *
 *   CATALOG_PROFILE       generic | apparel | jewellery | furniture | beauty | health   (default generic)
 *   CATALOG_PROFILE_JSON  optional JSON merged over the preset, e.g.
 *                         {"options":[{"name":"Volume"}],"types":["Perfume"]}
 *
 * Axis roles in the editor: axis 1 = one row per value, each with its own price/stock/SKU (size, volume,
 * storage); axis 2 = a group that owns its images (colour, finish, metal); axis 3 = an extra attribute
 * of the group (fabric, material, stone). Axes 2 and 3 are optional; a store may define only axis 1.
 */
export interface OptionAxis {
  name: string;
  /** Curated suggestions; values already used in the catalogue are added automatically. */
  suggestions: string[];
  /** Show colour chips next to values (axis 2 only). */
  swatch?: boolean;
  /** Pre-filled for a brand-new product (e.g. "M"); omit to start blank. */
  defaultValue?: string;
}

export interface MetafieldDef {
  key: string;
  label: string;
  /** Single-select fields replace their value; multi-select append. */
  single?: boolean;
  options: string[];
}

export interface CatalogProfile {
  id: string;
  /** 1 to 3 axes, in option1..option3 order. */
  options: OptionAxis[];
  types: string[];
  categories: string[];
  tags: string[];
  metafields: MetafieldDef[];
  defaults: {
    productType: string;
    weightGrams: number;
    /** length, breadth, height in cm; feeds the carrier's volumetric billing. */
    parcelCm: [number, number, number];
    /**
     * New variants start with batch and expiry tracking on (medicines, food, cosmetics). Staff
     * can still switch it per variant. Omitted means off.
     */
    trackBatches?: boolean;
  };
}

const DEFAULTS: CatalogProfile['defaults'] = { productType: '', weightGrams: 500, parcelCm: [20, 15, 10] };

export const generic: CatalogProfile = {
  id: 'generic',
  options: [{ name: 'Option', suggestions: [] }],
  types: [],
  categories: [],
  tags: ['bestseller', 'new', 'gift'],
  metafields: [],
  defaults: DEFAULTS,
};
