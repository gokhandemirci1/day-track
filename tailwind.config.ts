import type { Config } from "tailwindcss";
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        cream: "#FBF7F0",
        paper: "#FFFDF9",
        wash: "#F3EEE6",
        line: "#E4DCD0",
        fg: "#171717",
        mute: "#6B6560",
        deep: "#222222",
        coord: "#5C5854",
        rec: "#7A746C",
        bad: "#8A4B42",
      },
      fontFamily: {
        serif: ["var(--font-serif)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      maxWidth: { app: "68rem" },
    },
  },
  plugins: [],
};
export default config;
