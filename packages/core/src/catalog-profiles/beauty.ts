import type { CatalogProfile } from '../catalog-profile';

export const beauty: CatalogProfile = {
  id: 'beauty',
  options: [
    { name: 'Size', suggestions: ['10 ml', '30 ml', '50 ml', '100 ml', '200 ml', '250 ml', '500 ml', 'Pack of 2', 'Pack of 3'] },
    { name: 'Variant', suggestions: [] },
  ],
  types: ['Perfume', 'Skincare', 'Haircare', 'Makeup', 'Body care', 'Wellness', 'Gift set'],
  categories: [],
  tags: ['bestseller', 'new', 'vegan', 'gift', 'travel size'],
  metafields: [
    { key: 'skin_type', label: 'Skin type', options: ['All', 'Dry', 'Oily', 'Combination', 'Sensitive'] },
    { key: 'concern', label: 'Concern', options: ['Hydration', 'Acne', 'Anti-ageing', 'Brightening', 'Hair fall', 'Sun protection'] },
  ],
  defaults: { productType: '', weightGrams: 300, parcelCm: [15, 10, 8] },
};
