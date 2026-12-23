import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./devices/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        hardware: {
          bg: '#1a1a1a',
          panel: '#2a2a2a',
          label: '#888888',
          led: {
            on: '#00ff00',
            off: '#333333',
          },
        },
        mc: {
          bg: 'rgb(var(--mc-bg) / <alpha-value>)',
          surface: 'rgb(var(--mc-surface) / <alpha-value>)',
          raised: 'rgb(var(--mc-raised) / <alpha-value>)',
          ink: 'rgb(var(--mc-ink) / <alpha-value>)',
          muted: 'rgb(var(--mc-muted) / <alpha-value>)',
          faint: 'rgb(var(--mc-faint) / <alpha-value>)',
          line: 'rgb(var(--mc-line) / <alpha-value>)',
          accent: 'rgb(var(--mc-accent) / <alpha-value>)',
          ok: 'rgb(var(--mc-ok) / <alpha-value>)',
          'ok-ink': 'rgb(var(--mc-ok-ink) / <alpha-value>)',
          bad: 'rgb(var(--mc-bad) / <alpha-value>)',
          hint: 'rgb(var(--mc-hint) / <alpha-value>)',
          'hint-ink': 'rgb(var(--mc-hint-ink) / <alpha-value>)',
        },
        os: {
          bg: 'rgb(var(--os-bg) / <alpha-value>)',
          surface: 'rgb(var(--os-surface) / <alpha-value>)',
          raised: 'rgb(var(--os-raised) / <alpha-value>)',
          ink: 'rgb(var(--os-ink) / <alpha-value>)',
          muted: 'rgb(var(--os-muted) / <alpha-value>)',
          faint: 'rgb(var(--os-faint) / <alpha-value>)',
          line: 'rgb(var(--os-line) / <alpha-value>)',
          accent: 'rgb(var(--os-accent) / <alpha-value>)',
          ok: 'rgb(var(--os-ok) / <alpha-value>)',
          bad: 'rgb(var(--os-bad) / <alpha-value>)',
          hint: 'rgb(var(--os-hint) / <alpha-value>)',
          'hint-ink': 'rgb(var(--os-hint-ink) / <alpha-value>)',
          'ok-ink': 'rgb(var(--os-ok-ink) / <alpha-value>)',
          wood: 'rgb(var(--os-wood) / <alpha-value>)',
        },
        teaching: {
          current: '#00ff00',
          target: '#ffaa00',
          correct: '#00ff00',
          wrong: '#ff0000',
        },
      },
      fontFamily: {
        label: ['"Arial Narrow"', '"Roboto Condensed"', 'Arial', 'sans-serif'],
        'mc-serif': ['ui-serif', '"New York"', '"Iowan Old Style"', '"Palatino Linotype"', 'Palatino', 'Georgia', 'serif'],
        'mc-sans': ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Text"', 'system-ui', '"Segoe UI"', 'Roboto', 'sans-serif'],
        'os-serif': ['ui-serif', '"New York"', '"Iowan Old Style"', '"Palatino Linotype"', 'Palatino', 'Georgia', 'serif'],
      },
      screens: {
        // Touch screens with room for a side column (iPad landscape): the lesson coach
        // floats instead, so the instrument panel keeps the full width
        'coarse-lg': { raw: '(pointer: coarse) and (min-width: 1024px)' },
        // Any touch screen: toolbar targets get the 44 px minimum
        coarse: { raw: '(pointer: coarse)' },
      },
    },
  },
  plugins: [],
};
export default config;
