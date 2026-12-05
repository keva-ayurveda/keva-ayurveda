import type { CatalogProfile } from '../catalog-profile';

export const furniture: CatalogProfile = {
  id: 'furniture',
  options: [
    { name: 'Size', suggestions: ['Single', 'Double', 'Queen', 'King', '2 Seater', '3 Seater', 'Small', 'Medium', 'Large'] },
    { name: 'Finish', swatch: true, suggestions: ['Walnut', 'Oak', 'Teak', 'White', 'Black', 'Natural', 'Grey'] },
    { name: 'Material', suggestions: ['Solid Wood', 'Engineered Wood', 'Metal', 'Fabric', 'Leather', 'Cane', 'Glass'] },
  ],
  types: ['Sofa', 'Bed', 'Table', 'Chair', 'Wardrobe', 'Shelf', 'Desk', 'Decor'],
  categories: [],
  tags: ['bestseller', 'new', 'assembly included', 'made to order'],
  metafields: [
    { key: 'room', label: 'Room', options: ['Living room', 'Bedroom', 'Dining', 'Study', 'Outdoor', 'Kids'] },
    { key: 'assembly', label: 'Assembly', single: true, options: ['Pre-assembled', 'DIY', 'Professional assembly included'] },
    { key: 'warranty', label: 'Warranty', single: true, options: ['None', '1 year', '2 years', '5 years', '10 years'] },
  ],
  // Bulky goods: set real weights and parcel sizes per product.
  defaults: { productType: '', weightGrams: 15000, parcelCm: [100, 60, 40] },
};
