import type { Config } from "tailwindcss";

// NordInvest brand = light + blue (slate/blue/indigo/emerald).
// Legacy token names (navy/gold/cream/stone) are remapped to the new palette so
// every existing page adopts the rebrand without per-file rewrites. The --lg-* variables are
// only set on the dark public site ([data-site]); everywhere else the fallback hex applies.
const STEPS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];
/** A Tailwind colour scale that reads the CSS variables in globals.css (one place to restyle). */
const scale = (n: string) => Object.fromEntries(STEPS.map((k) => [k, `rgb(var(--${n}-${k}) / <alpha-value>)`]));

const config: Config = {
  content: ["./src/**/*.{ts,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        slate: scale("slate"),
        blue: scale("blue"),
        emerald: scale("emerald"),
        rose: scale("rose"),
        amber: scale("amber"),
        white: "rgb(var(--white) / <alpha-value>)",
        ink: "rgb(var(--ink) / <alpha-value>)",
        page: "rgb(var(--page) / <alpha-value>)",
        band: "rgb(var(--band) / <alpha-value>)",
        navy: {
          900: "rgb(var(--lg-navy-900, 15 23 42) / <alpha-value>)", // slate-900 — dark surfaces, featured card
          800: "rgb(var(--lg-navy-800, 30 41 59) / <alpha-value>)", // slate-800
          700: "rgb(var(--lg-navy-700, 51 65 85) / <alpha-value>)", // slate-700
        },
        gold: {
          400: "rgb(var(--lg-gold-400, 96 165 250) / <alpha-value>)", // blue-400
          500: "rgb(var(--lg-gold-500, 37 99 235) / <alpha-value>)", // blue-600 — primary accent
          600: "rgb(var(--lg-gold-600, 29 78 216) / <alpha-value>)", // blue-700 — hover
        },
        cream: {
          50: "rgb(var(--lg-cream-50, 248 250 252) / <alpha-value>)", // slate-50 — page background
          100: "rgb(var(--lg-cream-100, 241 245 249) / <alpha-value>)", // slate-100
        },
        stone: {
          200: "rgb(var(--lg-stone-200, 226 232 240) / <alpha-value>)", // slate-200 — borders
          400: "rgb(var(--lg-stone-400, 148 163 184) / <alpha-value>)", // slate-400 — muted
          600: "rgb(var(--lg-stone-600, 71 85 105) / <alpha-value>)", // slate-600 — secondary text
          900: "rgb(var(--lg-stone-900, 15 23 42) / <alpha-value>)", // slate-900 — body text
          // Tailwind's own stone steps, readable by the dark public site.
          500: "rgb(var(--lg-stone-500, 120 113 108) / <alpha-value>)",
          700: "rgb(var(--lg-stone-700, 68 64 60) / <alpha-value>)",
          800: "rgb(var(--lg-stone-800, 41 37 36) / <alpha-value>)",
        },
        data: {
          pos: "#10b981", // emerald-500
          warn: "#f59e0b", // amber-500
          neg: "#f43f5e", // rose-500
        },
      },
      fontFamily: {
        // All roles map to Inter — single bold grotesque brand voice.
        sans: ["var(--font-inter)", "-apple-system", "system-ui", "sans-serif"],
        serif: ["var(--font-inter)", "-apple-system", "system-ui", "sans-serif"],
        mono: ["var(--font-inter)", "ui-monospace", "monospace"],
        heading: ["var(--font-heading)", "-apple-system", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-inter)", "-apple-system", "system-ui", "sans-serif"],
        // Landing page only (see components/home/fonts.ts).
        thesis: ["var(--font-serif-display)", "Georgia", "Times New Roman", "serif"],
        geist: ["var(--font-geist)", "-apple-system", "system-ui", "sans-serif"],
      },
      borderRadius: {
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
        "2xl": "var(--radius-2xl)",
      },
      letterSpacing: {
        micro: "0.12em",
      },
      maxWidth: {
        "7xl": "80rem",
      },
      transitionTimingFunction: {
        standard: "cubic-bezier(0.4, 0, 0.2, 1)",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(16px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.6s cubic-bezier(0.4,0,0.2,1) both",
      },
    },
  },
  plugins: [],
};

export default config;
