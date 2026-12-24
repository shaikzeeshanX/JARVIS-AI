import type { Config } from "tailwindcss"

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Theme-aware palette — values live in app/globals.css.
        void: "rgb(var(--jarvis-void) / <alpha-value>)",
        panel: "rgb(var(--jarvis-panel) / <alpha-value>)",
        edge: "rgb(var(--jarvis-edge) / <alpha-value>)",
        arc: {
          dim: "rgb(var(--jarvis-arc-dim) / <alpha-value>)",
          DEFAULT: "rgb(var(--jarvis-arc) / <alpha-value>)",
          bright: "rgb(var(--jarvis-arc-bright) / <alpha-value>)",
        },
        // Themed text scale (replaces slate-* inside the JARVIS app).
        ink: {
          50: "rgb(var(--jarvis-ink-50) / <alpha-value>)",
          100: "rgb(var(--jarvis-ink-100) / <alpha-value>)",
          200: "rgb(var(--jarvis-ink-200) / <alpha-value>)",
          300: "rgb(var(--jarvis-ink-300) / <alpha-value>)",
          400: "rgb(var(--jarvis-ink-400) / <alpha-value>)",
          500: "rgb(var(--jarvis-ink-500) / <alpha-value>)",
          600: "rgb(var(--jarvis-ink-600) / <alpha-value>)",
          700: "rgb(var(--jarvis-ink-700) / <alpha-value>)",
        },
      },
      fontFamily: {
        display: ["'Space Grotesk'", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        glow: "0 0 24px rgb(var(--jarvis-arc) / 0.25)",
        "glow-strong": "0 0 48px rgb(var(--jarvis-arc) / 0.4)",
      },
      keyframes: {
        "fade-up": {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        "pulse-soft": {
          "0%, 100%": { opacity: "0.6" },
          "50%": { opacity: "1" },
        },
        // JARVIS zooms in and out while answering — a gentle, contained pulse.
        breathe: {
          "0%, 100%": { transform: "scale(1)" },
          "50%": { transform: "scale(1.05)" },
        },
        // While JARVIS is speaking: a stronger zoom so the cube visibly
        // "talks" with him without overflowing its clipped frame.
        speak: {
          "0%, 100%": { transform: "scale(1)" },
          "50%": { transform: "scale(1.09)" },
        },
        // While the mic is on and the user is speaking: light-blue voice
        // interface zooms and sways with the live conversation.
        listen: {
          "0%, 100%": { transform: "scale(1) rotate(0deg)" },
          "30%": { transform: "scale(1.06) rotate(-1.2deg)" },
          "65%": { transform: "scale(1.1) rotate(1.2deg)" },
        },
      },
      animation: {
        "fade-up": "fade-up 0.35s ease-out both",
        "pulse-soft": "pulse-soft 2.2s ease-in-out infinite",
        breathe: "breathe 1.5s ease-in-out infinite",
        speak: "speak 0.85s ease-in-out infinite",
        listen: "listen 0.85s ease-in-out infinite",
      },
    },
  },
  plugins: [],
}

export default config
