import type { Theme, TypeRole } from './types';

export interface ResolvedTextStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
  textTransform?: 'uppercase';
  fontVariant?: ['tabular-nums'];
}

const round = (n: number) => Math.round(n * 100) / 100;

/** A type role as a React Native text style (plain object, so it is testable without RN). */
export function resolveTextStyle(theme: Theme, role: TypeRole): ResolvedTextStyle {
  const t = theme.type[role];
  const style: ResolvedTextStyle = {
    fontFamily: theme.fonts[t.font][t.weight],
    fontSize: t.size,
    lineHeight: round(t.size * t.lineHeight),
  };
  if (t.tracking) style.letterSpacing = round(t.size * t.tracking);
  if (t.uppercase) style.textTransform = 'uppercase';
  if (t.tabular) style.fontVariant = ['tabular-nums'];
  return style;
}
