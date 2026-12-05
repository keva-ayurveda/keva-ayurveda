import type { CatalogProfile, MetafieldDef } from '../catalog-profile';

/** Apparel: size x colour x fabric, Shopify-style clothing attributes. */
const METAFIELDS: MetafieldDef[] = [
  {
    key: 'age_group',
    label: 'Age group',
    single: true,
    options: ['Newborn', 'Infant', 'Toddler', 'Kids', 'Teens', 'Adults', 'All ages'],
  },
  {
    key: 'care_instructions',
    label: 'Care instructions',
    options: [
      'Machine washable',
      'Hand wash',
      'Dry clean only',
      'Tumble dry',
      'Line dry',
      'Ironing instructions',
      'Do not bleach',
      'Do not iron',
    ],
  },
  {
    key: 'clothing_features',
    label: 'Clothing features',
    options: [
      'Stretchable',
      'Breathable',
      'Water resistant',
      'Windproof',
      'Quick dry',
      'Anti-wrinkle',
      'Insulated',
      'Pockets',
      'Hooded',
      'Reversible',
    ],
  },
  {
    key: 'dress_occasion',
    label: 'Dress occasion',
    options: [
      'Everyday',
      'Casual',
      'Formal',
      'Business',
      'Party',
      'Wedding',
      'Festive',
      'Sports',
      'Dance',
      'Beach',
      'Loungewear',
    ],
  },
  {
    key: 'neckline',
    label: 'Neckline',
    options: ['Round', 'Crew', 'V-neck', 'Collared', 'Polo', 'Turtleneck', 'Boat', 'Scoop', 'Henley', 'Hooded'],
  },
  {
    key: 'sleeve_length_type',
    label: 'Sleeve length type',
    options: ['Sleeveless', 'Cap', 'Short', 'Half', 'Three-quarter', 'Long', 'Extra long'],
  },
  {
    key: 'target_gender',
    label: 'Target gender',
    options: ['Male', 'Female', 'Unisex'],
  },
  {
    key: 'top_length_type',
    label: 'Top length type',
    options: ['Cropped', 'Regular', 'Hip', 'Medium', 'Long', 'Extra long'],
  },
  {
    key: 'stretch_level',
    label: 'Stretch level',
    single: true,
    options: ['No stretch', 'Slight stretch', 'Moderate stretch', 'High stretch'],
  },
  {
    key: 'decoration_technique',
    label: 'Decoration technique',
    options: ['Printed', 'Screen print', 'Digital print', 'Sublimation', 'Embroidered', 'Applique', 'Embossed', 'Plain'],
  },
  {
    key: 'sleeve_style',
    label: 'Sleeve style',
    options: ['Regular', 'Raglan', 'Drop shoulder', 'Set-in', 'Cap', 'Puff', 'Bell', 'Rolled'],
  },
];

export const apparel: CatalogProfile = {
  id: 'apparel',
  options: [
    { name: 'Size', defaultValue: 'M', suggestions: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'Free Size'] },
    {
      name: 'Colour',
      swatch: true,
      defaultValue: 'Black',
      suggestions: ['Black', 'White', 'Beige', 'Grey', 'Navy', 'Olive', 'Maroon', 'Brown', 'Blue', 'Green', 'Red', 'Cream', 'Mustard', 'Lavender'],
    },
    { name: 'Fabric', defaultValue: 'Cotton', suggestions: ['Cotton', 'Cotton Blend', 'Polyester', 'Poly-Cotton', 'Linen', 'Fleece', 'Terry', 'Supima Cotton'] },
  ],
  types: ['T-Shirt', 'Polo', 'Shirt', 'Hoodie', 'Sweatshirt', 'Jeans', 'Trouser', 'Shorts', 'Jacket', 'Co-ord Set'],
  categories: ['T-Shirts in Clothing Tops', 'Polos in Clothing Tops', 'Shirts in Clothing Tops', 'Hoodies in Clothing Tops', 'Jeans in Clothing Bottoms', 'Trousers in Clothing Bottoms'],
  tags: ['oversized', 'regular fit', 'premium', 'cotton', 'casual', 'new drop', 'bestseller'],
  metafields: METAFIELDS,
  defaults: { productType: 'T-Shirt', weightGrams: 250, parcelCm: [30, 24, 3] },
};
