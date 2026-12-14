import { createTheme } from './create-theme';
import { kevaTheme } from './keva';
import type { Theme } from './types';

/**
 * Selectable themes. `EXPO_PUBLIC_THEME` picks one at start-up (default "keva").
 *
 * "sandstone" is a palette-swap check: the same layout in a warm gold/terracotta palette with no
 * component changes. It is how a new client's palette (or a seasonal theme) slots in.
 */
export const themes = {
  keva: kevaTheme,
  sandstone: createTheme(kevaTheme, {
    name: 'sandstone',
    colors: {
      background: '#f6f0e4',
      backgroundAlt: '#ece3d1',
      backgroundGlow: '#e9b872',
      surface: '#fbf8f1',
      muted: '#ece3d1',
      text: '#1f1a14',
      textMuted: '#3d352c',
      textOnPrimary: '#1f1a14',
      primary: '#e9b872',
      primaryPressed: '#f2cd94',
      primarySoft: '#f4e4bd',
      accent: '#b0662b',
      accentText: '#8f4a14',
      inverse: '#3a2414',
      inverseAlt: '#4d3220',
      border: 'rgba(31,26,20,0.14)',
      borderStrong: 'rgba(58,36,20,0.35)',
      ring: '#b0662b',
    },
    shadow: { cta: { color: '#b0662b' } },
  }),
} satisfies Record<string, Theme>;

export type ThemeName = keyof typeof themes;

export function themeFromEnv(name: string | undefined): Theme {
  return (name && name in themes ? themes[name as ThemeName] : themes.keva) as Theme;
}
