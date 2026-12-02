/**
 * Shopify-style category metafields for apparel (Clothing › Tops). Each definition drives a
 * chip picker in the product form; chosen values are persisted under namespace 'category'
 * keyed by `key` (see apps/api/src/routes/admin.ts).
 *
 * Colour, Size and Fabric are intentionally NOT here — they are derived read-only from the
 * product's variants (option1/2/3) so the same data is never entered twice.
 */
export interface MetafieldDef {
  key: string;
  label: string;
  /** Single-select fields replace their value; multi-select append. */
  single?: boolean;
  options: string[];
}

export const CATEGORY_METAFIELDS: MetafieldDef[] = [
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
