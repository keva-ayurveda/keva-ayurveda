/**
 * Feature flags (the `feature_flags` table; declared in @store/core FEATURE_FLAGS).
 *
 * Read on hot paths (every cart quote and checkout, through loadStoreConfig), so they are cached
 * like the store config: 30 s TTL as a backstop, dropped at once by the admin write path.
 * Without a database every flag takes its declared default.
 */
import { db, schema } from '@store/db';
import { resolveFeatureFlags, type FeatureFlagKey, type FeatureFlags } from '@store/core';

const CACHE_TTL_MS = 30_000;
let cache: { at: number; value: FeatureFlags } | null = null;
let inflight: Promise<FeatureFlags> | null = null;

export function invalidateFeatureFlags(): void {
  cache = null;
}

export async function loadFeatureFlags(): Promise<FeatureFlags> {
  if (!db) return resolveFeatureFlags([]);
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.value;
  if (inflight) return inflight;
  const load = db
    .select({ key: schema.featureFlags.key, enabled: schema.featureFlags.enabled })
    .from(schema.featureFlags)
    .then((rows) => {
      const value = resolveFeatureFlags(rows);
      cache = { at: Date.now(), value };
      return value;
    });
  inflight = load;
  load.then(
    () => (inflight = null),
    () => (inflight = null),
  );
  return load;
}

export async function isFeatureEnabled(key: FeatureFlagKey): Promise<boolean> {
  return (await loadFeatureFlags())[key];
}
