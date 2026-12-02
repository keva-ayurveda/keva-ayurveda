import { env } from './env';
import { customerAssertion, mcpAssertion } from './tokens';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Who a call is made as. The API re-checks every identity; this client only carries it. */
export type Caller =
  | { kind: 'public' }
  | { kind: 'staff'; userId: string }
  | { kind: 'customer'; userId: string; scopes: string[] }
  | { kind: 'service' };

type Query = Record<string, string | number | undefined>;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  query?: Query;
  body?: unknown;
  cartToken?: string;
  timeoutMs?: number;
}

/**
 * One request to the CARIBOUELK API. Every call carries the service key, which exempts this
 * service from the API's per-IP limit (it applies its own) and is what the internal grant routes
 * require. Staff calls add a staff assertion: the API re-checks the staff row and its MCP route
 * allowlist on every call. Customer calls add a customer assertion: the API only honours it on the
 * customer routes the shopper's approved permissions cover.
 */
export async function api<T = unknown>(caller: Caller, path: string, opts: RequestOptions = {}): Promise<T> {
  const url = new URL(env.apiUrl + path);
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
  }
  const headers: Record<string, string> = { accept: 'application/json', 'x-mcp-service-key': env.serviceSecret };
  if (caller.kind === 'staff') headers['x-mcp-assertion'] = mcpAssertion(caller.userId);
  if (caller.kind === 'customer') headers['x-mcp-customer'] = customerAssertion(caller.userId, caller.scopes);
  if (opts.cartToken) headers['x-cart-token'] = opts.cartToken;
  const method = opts.method ?? 'GET';
  const hasBody = method !== 'GET' && method !== 'DELETE';
  if (hasBody) headers['content-type'] = 'application/json';

  const res = await fetch(url, {
    method,
    headers,
    body: hasBody ? JSON.stringify(opts.body ?? {}) : undefined,
    signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
  });
  if (res.status === 204) return { ok: true } as T;
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    /* empty or non-JSON body */
  }
  if (!res.ok) {
    const j = (json ?? {}) as { error?: string; reason?: string };
    throw new ApiError(res.status, [j.error, j.reason].filter(Boolean).join(': ') || `API responded ${res.status}`);
  }
  return json as T;
}

/** GET as a staff member (admin connector). */
export function apiGet<T = unknown>(staffUserId: string, path: string, query?: Query): Promise<T> {
  return api<T>({ kind: 'staff', userId: staffUserId }, path, { query });
}

/**
 * Mutating call as a staff member. Only routes on the API's MCP allowlist (and body guards) get
 * through; the API also writes an audit row first and refuses the call if it cannot.
 */
export function apiSend<T = unknown>(
  staffUserId: string,
  method: 'POST' | 'PATCH',
  path: string,
  body?: unknown,
): Promise<T> {
  return api<T>({ kind: 'staff', userId: staffUserId }, path, { method, body, timeoutMs: 30_000 });
}
