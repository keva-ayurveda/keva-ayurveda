/**
 * Typed API client for the storefront + admin.
 * (Will be generated from the API's OpenAPI spec; hand-written stub for now.)
 */
export interface SdkOptions {
  baseUrl: string;
  getToken?: () => string | null | undefined;
}

export function createClient({ baseUrl, getToken }: SdkOptions) {
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const token = getToken?.();
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
    if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`);
    return (await res.json()) as T;
  }

  return {
    health: () => request<{ status: string }>('/health'),
    listProducts: () => request<unknown[]>('/v1/products'),
    getProduct: (handle: string) => request<unknown>(`/v1/products/${handle}`),
  };
}

export type CaribouelkClient = ReturnType<typeof createClient>;
