export type ClassValue = string | false | null | undefined;

/** Tiny classnames joiner (no dependency). */
export function cn(...classes: ClassValue[]): string {
  return classes.filter(Boolean).join(' ');
}

/** Design tokens mirrored from design-system/caribouelk/MASTER.md. */
export const tokens = {
  colors: {
    primary: '#1C1917',
    secondary: '#44403C',
    accent: '#A16207',
    accentHover: '#845009',
    background: '#FAFAF9',
    foreground: '#0C0A09',
    border: '#D6D3D1',
    sand: '#F1ECE3',
    destructive: '#DC2626',
    success: '#3F7D5A',
  },
  fonts: { display: 'Maven Pro', sans: 'Montserrat' },
} as const;
