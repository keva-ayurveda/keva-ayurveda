import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { StyleSheet, type ImageStyle, type TextStyle, type ViewStyle } from 'react-native';
import { resolveTextStyle } from './text-style';
import type { ShadowRole, Theme, TypeRole } from './types';

const ThemeContext = createContext<Theme | null>(null);

export function ThemeProvider({ theme, children }: { theme: Theme; children: ReactNode }) {
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const t = useContext(ThemeContext);
  if (!t) throw new Error('useTheme must be used inside ThemeProvider');
  return t;
}

/** A theme role as a React Native text style. */
export function textStyle(theme: Theme, role: TypeRole): TextStyle {
  return resolveTextStyle(theme, role) as TextStyle;
}

/** A theme shadow as React Native style props (iOS shadow + Android elevation). */
export function shadowStyle(theme: Theme, role: ShadowRole): ViewStyle {
  const s = theme.shadow[role];
  return {
    shadowColor: s.color,
    shadowOpacity: s.opacity,
    shadowRadius: s.radius,
    shadowOffset: { width: 0, height: s.offsetY },
    elevation: s.elevation,
  };
}

/**
 * `StyleSheet.create` bound to the current theme, memoised per theme:
 *
 *   const useStyles = makeStyles((t) => ({ card: { backgroundColor: t.colors.surface } }));
 *   const s = useStyles();
 */
type NamedStyles = Record<string, ViewStyle | TextStyle | ImageStyle>;

export function makeStyles<S extends NamedStyles>(factory: (theme: Theme) => S & NamedStyles) {
  const cache = new WeakMap<Theme, Readonly<S>>();
  return function useStyles(): Readonly<S> {
    const theme = useTheme();
    return useMemo(() => {
      const hit = cache.get(theme);
      if (hit) return hit;
      const styles = StyleSheet.create(factory(theme)) as Readonly<S>;
      cache.set(theme, styles);
      return styles;
    }, [theme]);
  };
}
