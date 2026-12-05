import type { CatalogProfile } from '../catalog-profile';

export const jewellery: CatalogProfile = {
  id: 'jewellery',
  options: [
    { name: 'Size', suggestions: ['Free Size', 'Adjustable', '6', '7', '8', '9', '10', '12', '14', '16', '18'] },
    { name: 'Metal', swatch: true, suggestions: ['Gold', 'Rose Gold', 'Silver', 'Platinum', 'Oxidised'] },
    { name: 'Stone', suggestions: ['None', 'Diamond', 'Cubic Zirconia', 'Pearl', 'Ruby', 'Emerald', 'Sapphire'] },
  ],
  types: ['Ring', 'Necklace', 'Earrings', 'Bracelet', 'Pendant', 'Bangle', 'Anklet', 'Chain', 'Set'],
  categories: [],
  tags: ['bridal', 'daily wear', 'gift', 'handmade', 'bestseller'],
  metafields: [
    { key: 'purity', label: 'Purity', single: true, options: ['9K', '14K', '18K', '22K', '24K', '925 Silver', 'Alloy'] },
    { key: 'occasion', label: 'Occasion', options: ['Daily wear', 'Wedding', 'Festive', 'Party', 'Gifting'] },
    { key: 'target_gender', label: 'Target gender', single: true, options: ['Women', 'Men', 'Unisex', 'Kids'] },
  ],
  defaults: { productType: '', weightGrams: 100, parcelCm: [12, 10, 5] },
};
