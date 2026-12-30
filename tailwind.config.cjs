/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./my-booking.html",
    "./units/**/*.html",
    "./book/**/*.html",
    "./guide/**/*.html",
    "./staycation-near-moa-arena/**/*.html",
    "./staycation-near-smx-convention-center/**/*.html",
    "./shore-residences-pasay/**/*.html",
    "./naia-airport-staycation-pasay/**/*.html",
    "./js/**/*.js",
    "./scripts/**/*.mjs",
    "./_worker.js",
  ],
  theme: {
    container: {
      center: true,
      padding: {
        DEFAULT: "1rem",
        sm: "1.5rem",
        lg: "2rem",
        xl: "2.5rem",
      },
      screens: {
        sm: "640px",
        md: "768px",
        lg: "1024px",
        xl: "1280px",
        "2xl": "1280px",
      },
    },
    extend: {
      colors: {
        // Official studio-main rebrand palette (all verified WCAG AA/AAA)
        "prime-blue": "#286DB2",
        "harbor-blue": "#174A80",
        "midnight-navy": "#142E4B",
        "morning-blue": "#EAF3FC",
        mist: "#F5F8FC",
        "brand-border": "#D9E4EF",
        "brand-input-border": "#9FB6CE",
        "brand-ink-secondary": "#50647D",

        // Clean semantic aliases (prevents any legacy yellow/charcoal token leak)
        charcoal: {
          light: "#50647D",
          DEFAULT: "#142E4B",
          dark: "#0E2238",
        },
        brand: {
          50: "#F5F8FC",
          100: "#EAF3FC",
          200: "#D9E4EF",
          300: "#9FB6CE",
          500: "#286DB2",
          700: "#174A80",
          900: "#142E4B",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", '"Segoe UI"', "sans-serif"],
        serif: ["Inter", "system-ui", "-apple-system", '"Segoe UI"', "sans-serif"],
      },
      boxShadow: {
        card: "0 1px 3px rgba(20, 46, 75, 0.05), 0 4px 12px rgba(20, 46, 75, 0.03)",
        "card-hover": "0 8px 24px rgba(20, 46, 75, 0.09)",
      },
    },
  },
  plugins: [],
};
