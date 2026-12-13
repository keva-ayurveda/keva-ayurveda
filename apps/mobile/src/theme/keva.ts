import type { Theme } from './types';

/**
 * Keva Ayurveda's theme, from the Keva design system tokens (`ds/keva-ayurveda/tokens.json` in the
 * "Keva Ayurveda app — iOS" design). The only file in the app that holds brand colours and fonts.
 *
 * 60/30/10: ivory ground, sage call to action, forest ink.
 */
export const kevaTheme: Theme = {
  name: 'keva',
  scheme: 'light',
  colors: {
    background: '#ecf4e8', // ivory
    backgroundAlt: '#e1efdb', // cream
    backgroundGlow: '#93da97', // sage, used at low opacity
    surface: '#f6faf3', // card
    surfaceRaised: '#ffffff',
    muted: '#dcebd6',
    text: '#0d1f17', // ink / forest-950
    textMuted: '#3f5547', // ink-soft, 7.2:1 on ivory
    textOnPrimary: '#0d1f17',
    textInverse: '#ffffff',
    textInverseMuted: 'rgba(255,255,255,0.72)',
    primary: '#93da97', // sage
    primaryPressed: '#abe7b2', // mint
    primarySoft: '#cbf3bb', // sage-100
    accent: '#5e8f36', // gold-500: icons, stars, rings only
    accentText: '#3c6b22', // gold-700: 5.6:1 on ivory
    inverse: '#12281e', // forest-900
    inverseAlt: '#1b3a2b', // forest-800
    border: 'rgba(13,31,23,0.14)',
    borderStrong: 'rgba(18,40,30,0.35)',
    ring: '#5e8f36',
    danger: '#a3402f',
    dangerSoft: '#f5d8d0',
    success: '#2f6b4a',
    successSoft: '#d9e9da',
    warning: '#8f5906',
    warningSoft: '#f4e4bd',
    overlay: 'rgba(13,31,23,0.45)',
    white: '#ffffff',
  },
  fonts: {
    display: {
      regular: 'Outfit_400Regular',
      medium: 'Outfit_500Medium',
      semibold: 'Outfit_600SemiBold',
      css: '"Outfit", system-ui, sans-serif',
    },
    body: {
      regular: 'WorkSans_400Regular',
      medium: 'WorkSans_500Medium',
      semibold: 'WorkSans_600SemiBold',
      css: '"Work Sans", system-ui, sans-serif',
    },
  },
  // Phone sizes from the design's tokens (display-xl is 30px on phones, section 22px).
  type: {
    display: { font: 'display', weight: 'medium', size: 30, lineHeight: 1.1, tracking: -0.03 },
    headline: { font: 'display', weight: 'medium', size: 26, lineHeight: 1.15, tracking: -0.03 },
    title: { font: 'display', weight: 'medium', size: 20, lineHeight: 1.2, tracking: -0.03 },
    section: { font: 'display', weight: 'semibold', size: 20, lineHeight: 1.2, tracking: -0.03 },
    cardTitle: { font: 'display', weight: 'medium', size: 17, lineHeight: 1.25, tracking: -0.03 },
    productTitle: { font: 'display', weight: 'semibold', size: 15, lineHeight: 1.3, tracking: -0.025 },
    price: { font: 'display', weight: 'semibold', size: 18, lineHeight: 1.3, tracking: -0.025, tabular: true },
    priceLg: { font: 'display', weight: 'semibold', size: 30, lineHeight: 1.1, tracking: -0.025, tabular: true },
    priceSm: { font: 'display', weight: 'semibold', size: 15, lineHeight: 1.3, tracking: -0.02, tabular: true },
    lead: { font: 'body', weight: 'regular', size: 15, lineHeight: 1.55 },
    body: { font: 'body', weight: 'regular', size: 15, lineHeight: 1.5 },
    bodyStrong: { font: 'body', weight: 'semibold', size: 15, lineHeight: 1.5 },
    label: { font: 'body', weight: 'semibold', size: 14, lineHeight: 1.43, tracking: 0.025 },
    labelSm: { font: 'body', weight: 'semibold', size: 13, lineHeight: 1.4, tracking: 0.02 },
    meta: { font: 'body', weight: 'medium', size: 13, lineHeight: 1.4 },
    metaStrong: { font: 'body', weight: 'semibold', size: 13, lineHeight: 1.4 },
    eyebrow: { font: 'body', weight: 'medium', size: 12, lineHeight: 1.33, tracking: 0.22, uppercase: true },
    caption: { font: 'body', weight: 'medium', size: 12, lineHeight: 1.35 },
    tabLabel: { font: 'body', weight: 'medium', size: 11, lineHeight: 1.27 },
    badge: { font: 'body', weight: 'semibold', size: 11, lineHeight: 1.45, tracking: 0.14, uppercase: true },
    count: { font: 'body', weight: 'semibold', size: 10, lineHeight: 1.2, tabular: true },
  },
  space: { xxs: 4, xs: 6, sm: 8, md: 12, lg: 16, xl: 20, '2xl': 24, '3xl': 28, '4xl': 40, '5xl': 64 },
  radius: { sm: 10, md: 13, lg: 16, xl: 22, card: 28, sheet: 32, full: 9999 },
  shadow: {
    soft: {
      color: '#0d1f17',
      opacity: 0.12,
      radius: 16,
      offsetY: 8,
      elevation: 3,
      css: '0 1px 2px rgb(13 31 23 / .05), 0 12px 32px -12px rgb(13 31 23 / .18)',
    },
    lift: {
      color: '#0d1f17',
      opacity: 0.22,
      radius: 28,
      offsetY: 16,
      elevation: 8,
      css: '0 2px 4px rgb(13 31 23 / .06), 0 28px 56px -20px rgb(13 31 23 / .32)',
    },
    cta: {
      color: '#3c8c46',
      opacity: 0.4,
      radius: 14,
      offsetY: 8,
      elevation: 4,
      css: '0 10px 24px -10px rgb(60 140 70 / .55)',
    },
  },
  size: { control: 52, controlSm: 40, icon: 22, iconSm: 18, tabBar: 64 },
};
