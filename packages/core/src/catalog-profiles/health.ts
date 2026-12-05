import type { CatalogProfile } from '../catalog-profile';

/**
 * Health and wellness: Ayurvedic and herbal medicines, supplements, personal care.
 * One variant row per pack size; an optional second axis for flavour or formulation.
 * Note: selling medicines needs the client's own licences (AYUSH manufacturing/drug licence as
 * applicable) and carrier/payment-gateway category approval; the engine does not enforce any of that.
 */
export const health: CatalogProfile = {
  id: 'health',
  options: [
    {
      name: 'Pack size',
      suggestions: ['30 tablets', '60 tablets', '90 tablets', '60 capsules', '100 ml', '200 ml', '450 ml', '100 g', '250 g', '500 g', 'Pack of 2', 'Pack of 3'],
    },
    { name: 'Variant', suggestions: ['Regular', 'Sugar-free'] },
  ],
  types: ['Tablets', 'Capsules', 'Powder (Churna)', 'Oil (Taila)', 'Syrup', 'Ghee (Ghrita)', 'Decoction (Kashaya)', 'Herbal tea', 'Balm', 'Supplement', 'Kit'],
  categories: [],
  tags: ['bestseller', 'new', 'doctor recommended', 'combo', 'sugar-free'],
  metafields: [
    { key: 'concern', label: 'Health concern', options: ['Joint care', 'Digestion', 'Immunity', 'Skin', 'Hair', 'Sleep & stress', 'Weight management', 'Diabetes care', "Women's health", 'Respiratory'] },
    { key: 'form', label: 'Form', single: true, options: ['Tablet', 'Capsule', 'Powder', 'Oil', 'Liquid', 'Paste', 'Ghee'] },
    { key: 'diet', label: 'Dietary', options: ['Vegetarian', 'Vegan', 'Sugar-free', 'Gluten-free'] },
    { key: 'usage', label: 'Usage', single: true, options: ['Over the counter', 'Take on doctor advice', 'For external use only'] },
  ],
  defaults: { productType: '', weightGrams: 300, parcelCm: [15, 10, 10], trackBatches: true },
};
