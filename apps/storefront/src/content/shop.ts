/**
 * Shelves on the /shop landing page: a few categories shown as short rows, each linking to its full
 * collection page. A shelf is skipped when its collection is unpublished or has fewer than two products,
 * so renaming or hiding a collection in admin never leaves an empty row.
 */
export type ShopShelf = { handle: string; title: string; blurb: string };

export const shopShelves: ShopShelf[] = [
  {
    handle: "diy-kit",
    title: "Ayurveda kits for home",
    blurb: "Potali, combo and Panchakarma detox kits to use at home.",
  },
  {
    handle: "joint-care",
    title: "For joints and everyday aches",
    blurb: "Syrups, oils and potalis for joint pain and stiffness.",
  },
  {
    handle: "suppliments",
    title: "Classical syrups and kashayas",
    blurb: "Herbal formulations for digestion, immunity, skin, hair and women's health.",
  },
];

/** The shelf placed before the "ask a doctor" band; the rest follow it. */
export const SHELVES_BEFORE_HELP = 1;

/**
 * Sample products for testing a full order, shown just under the categories on /shop. Picked by product tag
 * (set in admin); the section hides itself when no active product carries the tag, so deleting the samples
 * before launch removes it too.
 */
export const sampleShelf = {
  tag: "demo",
  title: "Sample products",
  blurb: "Placeholder products for trying a full order, from cart to payment. They are removed before the shop launches.",
  note: "For testing only",
};
