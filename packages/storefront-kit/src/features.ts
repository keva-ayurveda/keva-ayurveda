/**
 * Store-wide feature switches, as the public `GET /v1/features` reports them
 * (`{ features: { cod: false, ... } }`). For display only: the API enforces every flag itself.
 */

export type StoreFeatures = Record<string, boolean>;

type Request = <T>(path: string) => Promise<T>;

/** Built by `createStoreApi` with its own `request`, so base URL and error handling are shared. */
export function createFeaturesApi(request: Request) {
  return {
    /** Every flag the API knows, by key. A key that is missing means "off". */
    get: async (): Promise<StoreFeatures> => {
      const res = await request<{ features?: unknown }>('/v1/features');
      const out: StoreFeatures = {};
      if (res?.features && typeof res.features === 'object') {
        for (const [key, value] of Object.entries(res.features)) out[key] = value === true;
      }
      return out;
    },
  };
}
