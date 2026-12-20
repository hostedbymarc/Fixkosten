/** @type {import('tailwindcss').Config} */

// All colour values live in src/styles/tokens.css; Tailwind only references them.
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const c = (name) => v(`c-${name}`);

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  // hover: styles only for mouse / trackpad – on touch they used to stick after a tap
  future: { hoverOnlyWhenSupported: true },
  theme: {
    extend: {
      fontFamily: {
        sans: ['Outfit', 'system-ui', '-apple-system', 'sans-serif'],
      },
      // redesign-1-grundlook: Outfit is wider and heavier than Inter – „semibold“ is the heading weight (500),
      // „bold“ the emphasis (600); the big numbers are light (300)
      fontWeight: { light: '300', normal: '400', medium: '500', semibold: '500', bold: '600' },
      colors: {
        brand: {
          50: v('brand-50'),
          100: v('brand-100'),
          200: v('brand-200'),
          300: v('brand-300'),
          400: v('brand-400'),
          500: v('brand-500'),
          600: v('brand-600'),
          700: v('brand-700'),
          900: v('brand-900'),
        },
        canvas: c('canvas'),
        surface: c('surface'),
        raised: c('raised'),
        control: { DEFAULT: c('control'), edge: c('control-edge'), track: c('control-track'), on: c('control-on'), ink: c('on-control') },
        field: 'var(--field)',
        line: 'var(--line)',
        edge: 'var(--edge)',
        scrim: 'var(--scrim)',
        ink: { DEFAULT: c('ink'), soft: c('ink-soft'), mute: c('ink-mute'), faint: c('ink-faint') },
        // accent = filled surfaces (white text on top), accent-ink = text, links, borders
        accent: {
          DEFAULT: c('accent'),
          hover: c('accent-hover'),
          ink: c('accent-ink'),
          soft: c('accent-soft'),
          'soft-hover': c('accent-soft-hover'),
          strong: c('accent-strong'),
        },
        focus: c('focus'),
        // redesign-1-grundlook: green only for Rücklage, Polster progress and the active tab
        green: c('green'),
        'tab-on': c('tab-on'),
        btn: { DEFAULT: c('btn'), on: c('on-btn') },
        mark: c('mark'),
        'track-edge': c('track-edge'),
        paid: { DEFAULT: c('paid'), soft: c('paid-soft'), ink: c('paid-ink'), on: c('on-paid') },
        'check-open': c('check-open'),
        warn: { DEFAULT: c('warn'), icon: c('warn-icon'), soft: c('warn-soft') },
        over: { DEFAULT: c('over'), soft: c('over-soft') },
        danger: { DEFAULT: c('danger'), hover: c('danger-hover') },
        zinc: {
          50: c('zinc-50'),
          100: c('zinc-100'),
          200: c('zinc-200'),
          300: c('zinc-300'),
          900: c('zinc-900'),
        },
      },
      borderRadius: { card: '26px', tile: '22px' },
      boxShadow: {
        card: 'var(--glass-shadow)',
        sheet: 'var(--shadow-sheet)',
      },
    },
  },
  plugins: [],
};
