import type { Theme } from './types';

const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/**
 * The theme as CSS custom properties, for web surfaces that should match the app (an MCP app's
 * HTML view, a WebView, the storefront). Same role names, kebab-cased:
 * `colors.textMuted` → `--color-text-muted`, `space.lg` → `--space-lg`.
 */
export function toCssVariables(theme: Theme, selector = ':root'): string {
  const vars: string[] = [];
  for (const [k, v] of Object.entries(theme.colors)) vars.push(`--color-${kebab(k)}:${v}`);
  for (const [k, v] of Object.entries(theme.space)) vars.push(`--space-${k}:${v}px`);
  for (const [k, v] of Object.entries(theme.radius)) vars.push(`--radius-${k}:${v}px`);
  for (const [k, v] of Object.entries(theme.fonts)) vars.push(`--font-${k}:${v.css}`);
  for (const [k, v] of Object.entries(theme.shadow)) vars.push(`--shadow-${k}:${v.css}`);
  for (const [k, v] of Object.entries(theme.type)) {
    vars.push(`--text-${kebab(k)}-size:${v.size}px`, `--text-${kebab(k)}-line:${v.lineHeight}`);
  }
  return `${selector}{${vars.join(';')};}`;
}
