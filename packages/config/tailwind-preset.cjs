/**
 * CARIBOUELK Tailwind preset — mirrors design-system/caribouelk/MASTER.md
 * (E-commerce Luxury: premium dark + gold, Maven Pro/Montserrat, spacious).
 * @type {Partial<import('tailwindcss').Config>}
 */
module.exports = {
  theme: {
    extend: {
      colors: {
        primary: '#1C1917',
        'on-primary': '#FFFFFF',
        secondary: '#44403C',
        accent: { DEFAULT: '#A16207', hover: '#845009' },
        background: '#FAFAF9',
        foreground: '#0C0A09',
        muted: '#E8ECF0',
        border: '#D6D3D1',
        sand: '#F1ECE3',
        destructive: '#DC2626',
        success: '#3F7D5A',
      },
      fontFamily: {
        display: ['var(--font-display)', 'Avenir Next', 'Century Gothic', 'sans-serif'],
        sans: ['var(--font-montserrat)', 'system-ui', 'sans-serif'],
      },
      spacing: { md: '24px', lg: '32px', xl: '48px', '2xl': '64px', '3xl': '96px' },
      borderRadius: { xl: '12px', '2xl': '16px' },
      boxShadow: {
        md: '0 4px 12px rgba(28,25,23,.08)',
        lg: '0 12px 32px rgba(28,25,23,.12)',
      },
      maxWidth: { container: '1200px' },
    },
  },
};
