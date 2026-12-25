/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["DM Sans", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        body: ["DM Sans", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        heading: ["Manrope", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        display: ["Manrope", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        manrope: ["Manrope", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
        dmsans: ["DM Sans", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
      },
      colors: {
        ew: {
          "deep-forest": "#0F3D2E",
          green: "#22A652",
          "green-hover": "#1E9448",
          "soft-mint": "#D9F0DC",
          "off-white": "#F8FBF6",
          white: "#FFFFFF",
          charcoal: "#102A2A",
          "slate-green": "#526B63",
          "data-blue": "#3FA9E8",
          amber: "#F2A51A",
          "pale-sage": "#DCE9E0",
        },
        scope: {
          1: "#F2A51A",
          2: "#22A652",
          3: "#3FA9E8",
        },
      },
      borderRadius: {
        xl: "0.85rem",
        "2xl": "1rem",
      },
      boxShadow: {
        ew: "0 1px 2px rgba(15, 61, 46, 0.04), 0 4px 16px -4px rgba(15, 61, 46, 0.06)",
        "ew-lg": "0 8px 30px -8px rgba(15, 61, 46, 0.12)",
      },
    },
  },
  plugins: [],
}
