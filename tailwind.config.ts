import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{ts,tsx}'],
  darkMode: ['class'],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Titillium Web"', '"Barlow Condensed"', 'system-ui', 'sans-serif'],
        cond: ['"Barlow Condensed"', '"Titillium Web"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        bg: 'rgb(var(--bg) / <alpha-value>)',
        panel: 'rgb(var(--panel) / <alpha-value>)',
        ink: 'rgb(var(--ink) / <alpha-value>)',
        mute: 'rgb(var(--mute) / <alpha-value>)',
        line: 'rgb(var(--line) / <alpha-value>)',
        red: { DEFAULT: '#ff1e2d', deep: '#b3121b' },
        sector: { yellow: '#ffd400', green: '#22d36b', purple: '#a020f0' },
      },
    },
  },
  plugins: [],
} satisfies Config;
