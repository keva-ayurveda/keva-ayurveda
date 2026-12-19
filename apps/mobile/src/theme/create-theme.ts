import type { Theme, ThemeOverrides } from './types';

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function merge<T>(base: T, patch: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) return (patch === undefined ? base : patch) as T;
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    out[k] = merge((base as Record<string, unknown>)[k], v);
  }
  return out as T;
}

/** A new theme from `base` with each override applied in order. `base` is not changed. */
export function createTheme(base: Theme, ...overrides: ThemeOverrides[]): Theme {
  return overrides.reduce<Theme>((acc, o) => merge(acc, o), base);
}
