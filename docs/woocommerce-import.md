# Importing a WooCommerce catalogue

Moves a WooCommerce store's products, variants, categories and images into the engine and builds
the old-URL → new-URL redirect map. It reads the store's **public Store API**
(`/wp-json/wc/store/v1`, WooCommerce 6.4+), so no WooCommerce keys are needed and nothing on the
old site changes.

Code: `packages/db/src/import-woocommerce.ts` (CLI) and `packages/db/src/woocommerce/`.

## 1. Dry run

From the repo root (engine or client repo), with the client's `.env` in place:

```bash
pnpm --filter @store/db import:woocommerce --url https://shop.example.com --out ./out/woocommerce-import
```

- `--url` must be `https://` and the store root.
- Nothing is written to the database. If `DATABASE_URL` is set, existing rows are read so the plan
  shows creates, updates and conflicts; add `--no-db` to plan against an empty store.
- The default `--out` is `./out/woocommerce-import`, which git ignores. Keep it that way: the files
  hold the client's catalogue and must never be committed.

The output folder gets:

| File | What it is |
|---|---|
| `summary.md` | Counts, products not imported and why, per-product changes, warnings. Read this first. |
| `plan.json` | Every product and collection with its action (create / update / skip) and the exact row operations. |
| `redirects.csv` | `from,to,status` (301) for every imported product and category URL. |
| `stock-template.csv` | One row per variant: SKU, empty quantity, WooCommerce in-stock flag. |
| `source.json` | The raw snapshot read from WooCommerce. |

## 2. Review

- **Not imported**: grouped and external products, products without a price, products priced in
  another currency, variable products with more than three variation attributes.
- **Warnings**: generated SKUs, "any value" variations that were expanded, duplicate SKUs,
  duplicate category names.
- **Updates** (re-runs and stores with existing products): each change is listed. Title,
  description, prices, compare-at prices and SKUs follow WooCommerce; nothing is ever deleted.
- **Skipped (conflict)**: a product whose SKU already belongs to a different engine product. Fix
  the SKU on one side and re-run.

Mapping rules worth knowing:

- Handle = WordPress slug, lower-case `a-z0-9-`, with WordPress duplicate suffixes removed
  (`-2`, `-copy`) unless the title explains them (`soap-pack-of-2` stays).
- Prices come in the store's minor unit and are converted to paise. A regular price above the
  current price becomes the compare-at price.
- Variation attributes become option axes (option1..3, in WooCommerce order). Other attributes are
  kept as product metafields (namespace `attributes`). Each product also gets an
  `import/woocommerce` metafield with its WooCommerce id and permalink.
- Variants without a SKU get one (`<PARENT-SKU or HANDLE>-<OPTION-VALUES>`) because the stock
  import matches rows by SKU.
- Each category becomes a manual collection. A product joins its categories and all their parent
  categories (what a WooCommerce parent-category page lists). `uncategorized` is skipped.
- Descriptions are sanitised to basic formatting (paragraphs, lists, headings, links, images,
  tables). Scripts, iframes, styles, event handlers and `javascript:` links are removed. The short
  description goes first; SEO description is its first 160 characters.
- New variants get the weight, parcel size and batch tracking defaults of the store's catalogue
  profile (`CATALOG_PROFILE`).

## 3. Apply

Apply the snapshot you reviewed, not a fresh read:

```bash
pnpm --filter @store/db import:woocommerce --from-file ./out/woocommerce-import/source.json \
  --out ./out/woocommerce-import --apply
```

- Products are imported as **draft** unless you pass `--status active`. Collections follow the same
  status.
- One transaction per product, re-planned against the rows read inside it; a failure rolls back
  that product only and is listed in `apply-result.json`. Every written product and collection
  gets an `audit_log` row.
- Safe to re-run. Status only moves forward (draft → active with `--status active`); an archived
  product is never touched; staff-added tags, images, variants and collection links are kept.

## 4. Stock

The Store API only says in stock or out of stock, so no quantities are imported. Each new variant
gets a zero stock row at the default location.

1. Fill the `quantity` column of `stock-template.csv` (the `woocommerce_in_stock` column helps).
2. Import it in the admin: Inventory → Import (count mode). It matches rows by SKU.
3. For a batch-tracked catalogue (health profile), add batch number and expiry dates there too.

## 5. Images

Products point at the WooCommerce image URLs (`/wp-content/uploads/...`). **Before the domain moves
to the new storefront, copy the images to the store's media bucket**, or they break when WordPress
goes away. Also allow the old image host in the storefront's CSP `img-src` until then.

## 6. Redirects

Give `redirects.csv` to the storefront's redirect config (Next.js `redirects()`, Vercel or
Cloudflare bulk redirects). Options:

- `--product-path /shop/{handle}` and `--collection-path /c/{handle}` if the storefront uses other
  routes (defaults `/products/{handle}`, `/collections/{handle}`).
- `--trailing-slash keep|strip|both` (default `both`: one row with and one without the trailing
  slash, so it works whether or not the redirect layer normalises slashes).

Tag pages (`/product-tag/...`), the shop page and blog posts are not in the map; add them by hand.

## Not imported

Customers, orders, reviews, coupons, shipping zones, tax settings, stock quantities, hidden or
draft WooCommerce products (the public API does not list them), product weights and dimensions,
SEO plugin titles and meta descriptions.
