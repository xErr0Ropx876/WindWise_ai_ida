/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        retro: {
          canvas: "#F5F0E6",
          paper: "#FFFDF8",
          parchment: "#EFE9DC",
          rowAlt: "#FAF6EE",
          grid: "#E8E1D3",
          ink: "#141413",
          muted: "#52504A",
          coral: "#FF8DA1",
          coralHover: "#FF6B8B",
          mint: "#9BF0B4",
          lavender: "#C7B8FF",
          peach: "#FFC9A3",
          yellow: "#FFE885",
          tangerine: "#FFA94D",
          sky: "#A5E1FF",
          ice: "#C2ECFF",
          teal: "#A0F0D0",
        },
        navy: {
          950: "#F5F0E6",
          900: "#FFFDF8",
          850: "#FAF6EE",
          800: "#EFE9DC",
          700: "#D6CFC2",
        },
      },
      fontFamily: {
        serif: ['"Playfair Display"', "Georgia", "serif"],
        sans: ['"DM Sans"', "system-ui", "-apple-system", "sans-serif"],
        mono: ['"JetBrains Mono"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        "os-sm": "2px 2px 0px #141413",
        "os-md": "3px 3px 0px #141413",
        os: "4px 4px 0px #141413",
        "os-lg": "5px 5px 0px #141413",
      },
    },
  },
  plugins: [],
};
