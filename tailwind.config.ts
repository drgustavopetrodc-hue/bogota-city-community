import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#05070d",
          900: "#0a0e18",
          800: "#111726",
          700: "#1a2236",
        },
        butter: {
          50: "#fffbe6",
          100: "#fff3b0",
          200: "#ffe873",
          300: "#ffdc3d",
          400: "#fbc815",
          500: "#f2b100",
          600: "#c98a00",
        },
        bogota: {
          red: "#c1272d",
          blue: "#1f4fa8",
        },
      },
      fontFamily: {
        display: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      boxShadow: {
        glow: "0 0 0 1px rgba(251,200,21,.25), 0 10px 40px -10px rgba(251,200,21,.35)",
        card: "0 1px 0 0 rgba(255,255,255,.05) inset, 0 20px 50px -25px rgba(0,0,0,.8)",
      },
      keyframes: {
        rise: {
          "0%": { opacity: "0", transform: "translateY(14px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        toast: {
          "0%": { opacity: "0", transform: "translateY(12px) scale(.98)" },
          "100%": { opacity: "1", transform: "translateY(0) scale(1)" },
        },
      },
      animation: {
        rise: "rise .6s cubic-bezier(.2,.7,.2,1) both",
        toast: "toast .3s ease-out both",
      },
    },
  },
  plugins: [],
};
export default config;
