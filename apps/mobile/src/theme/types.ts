/**
 * The theme contract. Every visual value the UI kit uses comes from a `Theme`; components name a
 * role ("primary", "textMuted", "cardTitle"), never a hex code or font. A new brand or palette is a
 * new `Theme` object (or `createTheme(base, overrides)`), with no component changes.
 *
 * Kept free of React Native imports so web surfaces (an MCP app, the storefront) can read the same
 * object through `toCssVariables`.
 */

export interface ColorRoles {
  /** Page ground. */
  background: string;
  /** Alternate band behind sections. */
  backgroundAlt: string;
  /** Glow used by the soft gradient at the top of screens. Six-digit hex (alpha is appended). */
  backgroundGlow: string;
  /** Cards, sheets, inputs. */
  surface: string;
  /** Surface that sits above another surface (product image well, raised buttons). */
  surfaceRaised: string;
  /** Subtle fill: secondary chips, disabled steps. */
  muted: string;
  text: string;
  textMuted: string;
  /** Text and icons on `primary`. */
  textOnPrimary: string;
  /** Text and icons on `inverse`. */
  textInverse: string;
  /** Muted text on `inverse`. */
  textInverseMuted: string;
  /** Main call to action. */
  primary: string;
  primaryPressed: string;
  /** Soft tint of primary: selected options, promo bands, icon wells. */
  primarySoft: string;
  /** Icons, stars, focus ring: never body text. */
  accent: string;
  /** Accent used as text (eyebrows, savings, links) with enough contrast on `background`. */
  accentText: string;
  /** Dark surface: hero cards, active chips, dark buttons. */
  inverse: string;
  inverseAlt: string;
  border: string;
  /** Border of a focused or selected control. */
  borderStrong: string;
  ring: string;
  danger: string;
  dangerSoft: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  /** Scrim behind sheets and dialogs. */
  overlay: string;
  /** Neutral white for badges on dark fills and image wells. */
  white: string;
}

export type FontRole = 'display' | 'body';
export type FontWeight = 'regular' | 'medium' | 'semibold';

/** Font families as loaded by the app (one family name per weight on native) plus the CSS stack. */
export interface FontSet {
  regular: string;
  medium: string;
  semibold: string;
  /** CSS font-family stack for web surfaces. */
  css: string;
}

export interface TextStyleToken {
  font: FontRole;
  weight: FontWeight;
  /** px */
  size: number;
  /** Multiplier of size. */
  lineHeight: number;
  /** em, as in the design tokens (-0.03 = -0.03em). */
  tracking?: number;
  uppercase?: boolean;
  /** Use tabular figures (prices, codes). */
  tabular?: boolean;
}

export type TypeRole =
  | 'display'
  | 'headline'
  | 'title'
  | 'section'
  | 'cardTitle'
  | 'productTitle'
  | 'price'
  | 'priceLg'
  | 'priceSm'
  | 'lead'
  | 'body'
  | 'bodyStrong'
  | 'label'
  | 'labelSm'
  | 'meta'
  | 'metaStrong'
  | 'eyebrow'
  | 'caption'
  | 'tabLabel'
  | 'badge'
  | 'count';

export interface SpaceScale {
  xxs: number;
  xs: number;
  sm: number;
  md: number;
  lg: number;
  xl: number;
  '2xl': number;
  '3xl': number;
  '4xl': number;
  '5xl': number;
}

export interface RadiusScale {
  sm: number;
  md: number;
  lg: number;
  xl: number;
  card: number;
  sheet: number;
  full: number;
}

export interface ShadowToken {
  color: string;
  opacity: number;
  radius: number;
  offsetY: number;
  /** Android elevation. */
  elevation: number;
  /** The same shadow as CSS, for web surfaces. */
  css: string;
}

export type ShadowRole = 'soft' | 'lift' | 'cta';

export interface Theme {
  /** Identifier, e.g. "keva". */
  name: string;
  /** Status bar and system UI tone. */
  scheme: 'light' | 'dark';
  colors: ColorRoles;
  fonts: Record<FontRole, FontSet>;
  type: Record<TypeRole, TextStyleToken>;
  space: SpaceScale;
  radius: RadiusScale;
  shadow: Record<ShadowRole, ShadowToken>;
  /** Fixed control sizes, so touch targets stay consistent. */
  size: {
    control: number;
    controlSm: number;
    icon: number;
    iconSm: number;
    tabBar: number;
  };
}

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

/** A partial theme: a palette swap, a seasonal accent, a sub-brand. */
export type ThemeOverrides = DeepPartial<Theme>;
