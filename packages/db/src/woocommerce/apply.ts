/**
 * Runs planned row operations through a `RowWriter`. Kept free of database imports so tests can
 * drive it with an in-memory writer; `db.ts` provides the Drizzle writer used by the CLI.
 */
import type { CollectionValues, ProductPlan, ProductValues, RowOp, VariantValues } from './plan';

export interface RowWriter {
  insertCollection(handle: string, values: CollectionValues, publish: boolean): Promise<string>;
  updateCollection(id: string, set: Partial<Pick<CollectionValues, 'description' | 'imagePath'>>, publish: boolean): Promise<void>;
  collectionIdByHandle(handle: string): Promise<string | null>;
  insertProduct(values: ProductValues, publish: boolean): Promise<string>;
  updateProduct(id: string, set: Partial<ProductValues>, publish: boolean): Promise<void>;
  insertOption(productId: string, name: string, position: number): Promise<void>;
  insertVariant(productId: string, values: VariantValues): Promise<string>;
  updateVariant(id: string, set: Partial<VariantValues>): Promise<void>;
  /** A zero stock row at the stock location, if there is one. Never changes existing figures. */
  ensureStockRow(variantId: string): Promise<void>;
  insertMedia(productId: string, variantId: string | null, url: string, alt: string | null, position: number): Promise<void>;
  upsertMetafield(productId: string, namespace: string, key: string, value: unknown): Promise<void>;
  linkCollection(collectionId: string, productId: string, position: number): Promise<void>;
  audit(action: string, entity: string, entityId: string | null, data: unknown): Promise<void>;
}

/** Apply collection operations. Returns the number of operations run. */
export async function executeCollectionOps(ops: RowOp[], w: RowWriter): Promise<number> {
  let n = 0;
  for (const op of ops) {
    if (op.op === 'insert_collection') {
      const id = await w.insertCollection(op.handle, op.values, op.publish);
      await w.audit('collection.import', 'collection', id, { source: 'woocommerce', created: true, handle: op.handle });
    } else if (op.op === 'update_collection') {
      await w.updateCollection(op.id, op.set, op.publish);
      await w.audit('collection.import', 'collection', op.id, { source: 'woocommerce', handle: op.handle, set: op.set, publish: op.publish });
    } else {
      throw new Error(`unexpected ${op.op} in collection operations`);
    }
    n++;
  }
  return n;
}

/** Apply one product's operations (run inside that product's transaction). Returns its id. */
export async function executeProductOps(plan: ProductPlan, w: RowWriter): Promise<string | null> {
  let productId: string | null = plan.existingId ?? null;
  const variantIds = new Map<string, string>(Object.entries(plan.variantIds));
  const collectionIds = new Map<string, string>();
  const need = (): string => {
    if (!productId) throw new Error(`no product row for ${plan.handle}`);
    return productId;
  };

  for (const op of plan.ops) {
    switch (op.op) {
      case 'insert_product':
        productId = await w.insertProduct(op.values, op.publish);
        break;
      case 'update_product':
        await w.updateProduct(op.id, op.set, op.publish);
        break;
      case 'insert_option':
        await w.insertOption(need(), op.name, op.position);
        break;
      case 'insert_variant':
        variantIds.set(op.key, await w.insertVariant(need(), op.values));
        break;
      case 'update_variant':
        await w.updateVariant(op.id, op.set);
        break;
      case 'ensure_stock_row': {
        const id = variantIds.get(op.key);
        if (!id) throw new Error(`variant ${op.key} not written before its stock row`);
        await w.ensureStockRow(id);
        break;
      }
      case 'insert_media':
        await w.insertMedia(need(), op.variantKey ? (variantIds.get(op.variantKey) ?? null) : null, op.url, op.alt, op.position);
        break;
      case 'upsert_metafield':
        await w.upsertMetafield(need(), op.namespace, op.key, op.value);
        break;
      case 'link_collection': {
        const cid = collectionIds.get(op.handle) ?? (await w.collectionIdByHandle(op.handle));
        if (!cid) throw new Error(`collection ${op.handle} does not exist`);
        collectionIds.set(op.handle, cid);
        await w.linkCollection(cid, need(), op.position);
        break;
      }
      default:
        throw new Error(`unexpected ${op.op} in product operations`);
    }
  }
  if (productId && plan.ops.length) {
    await w.audit('product.import', 'product', productId, {
      source: 'woocommerce',
      sourceId: plan.sourceId,
      action: plan.action,
      matchedBy: plan.matchedBy ?? null,
      changes: plan.changes,
    });
  }
  return productId;
}
