/** @type {import('tailwindcss').Config} */

// Theme colours live in CSS variables (src/index.css). A plain `var(--x)` colour
// can't take Tailwind's opacity modifier (`bg-kronos-accent/20` was silently
// dropped from the build), so each colour goes through color-mix with
// <alpha-value>, which Tailwind fills with the modifier (or 1 when there is none).
const themed = (name) => `color-mix(in srgb, var(--color-${name}) calc(<alpha-value> * 100%), transparent)`;

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        kronos: {
          bg: themed('bg'),
          panel: themed('panel'),
          accent: themed('accent'),
          'accent-secondary': themed('accent-secondary'),
          text: themed('text'),
          dim: themed('text-dim'),
          // Layered surfaces (see the token block in index.css)
          shell: themed('shell'),
          surface: themed('surface'),
          'surface-hover': themed('surface-hover'),
          border: themed('border'),
        },
      },
      fontFamily: {
        sans: ['Outfit', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      boxShadow: {
        hologram: '0 0 15px var(--glow-color)',
      }
    },
  },
  plugins: [],
}
