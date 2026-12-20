import type { Config } from 'tailwindcss'

/**
 * WikiCrawl design system.
 *
 * The default Tailwind palette is replaced entirely so components can only
 * reach for tokens defined in app/globals.css. Every colour family keeps a
 * single OKLCH hue; shades only move lightness/chroma.
 */
const token = (name: string) => `oklch(var(--${name}) / <alpha-value>)`

const config: Config = {
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    colors: {
      transparent: 'transparent',
      current: 'currentColor',
      ink: {
        deep: token('ink-deep'),
        DEFAULT: token('ink'),
        soft: token('ink-soft'),
        raised: token('ink-raised'),
      },
      line: {
        DEFAULT: token('line'),
        strong: token('line-strong'),
      },
      paper: {
        DEFAULT: token('paper'),
        muted: token('paper-muted'),
        dim: token('paper-dim'),
      },
      lime: {
        DEFAULT: token('lime'),
        deep: token('lime-deep'),
      },
      teal: {
        light: token('teal-light'),
        DEFAULT: token('teal'),
        deep: token('teal-deep'),
      },
      coral: {
        light: token('coral-light'),
        DEFAULT: token('coral'),
        deep: token('coral-deep'),
      },
    },
    fontFamily: {
      sans: ['var(--font-display)'],
      mono: ['var(--font-mono)'],
    },
    // 11px is the floor: nothing smaller ships.
    fontSize: {
      '2xs': ['0.6875rem', { lineHeight: '1rem' }],
      xs: ['0.75rem', { lineHeight: '1.125rem' }],
      sm: ['0.875rem', { lineHeight: '1.375rem' }],
      base: ['1rem', { lineHeight: '1.6rem' }],
      lg: ['1.125rem', { lineHeight: '1.6rem' }],
      xl: ['1.375rem', { lineHeight: '1.75rem' }],
      '2xl': ['1.75rem', { lineHeight: '2.1rem' }],
      '3xl': ['2.25rem', { lineHeight: '2.5rem' }],
    },
    // Only weights that are actually loaded. No 300/thin.
    fontWeight: {
      normal: '400',
      medium: '500',
      semibold: '600',
    },
    borderRadius: {
      none: '0',
      sm: '2px',
      DEFAULT: '4px',
      md: '6px',
      lg: '8px',
      full: '9999px',
    },
    boxShadow: {
      none: 'none',
      sm: 'var(--shadow-sm)',
      DEFAULT: 'var(--shadow-md)',
      lg: 'var(--shadow-lg)',
    },
    extend: {
      transitionTimingFunction: {
        out: 'var(--ease-out)',
      },
      transitionDuration: {
        fast: 'var(--duration-fast)',
        base: 'var(--duration-base)',
      },
    },
  },
  plugins: [],
}
export default config
