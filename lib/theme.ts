export type ThemeId = "dark" | "light" | "aurora" | "neon" | "matrix"

export interface ThemeOption {
  id: ThemeId
  name: string
  description: string
  /** Swatch colours shown in the navigation picker. */
  colors: string[]
  /** Animated themes have a moving backdrop. */
  animated?: boolean
}

export const THEMES: ThemeOption[] = [
  {
    id: "dark",
    name: "Dark",
    description: "Classic JARVIS — deep space panels and cyan glow",
    colors: ["#05070d", "#0fa3ff"],
  },
  {
    id: "light",
    name: "Light",
    description: "Clean daylight workspace with sky-blue accents",
    colors: ["#f1f5f9", "#0369a1"],
  },
  {
    id: "aurora",
    name: "Aurora",
    description: "Animated northern-lights backdrop with mint and cyan glow",
    colors: ["#041016", "#22d3ee", "#6ee7b7"],
    animated: true,
  },
  {
    id: "neon",
    name: "Neon",
    description: "Animated synthwave backdrop with pink and violet neon",
    colors: ["#0d0618", "#ec4899", "#22d3ee"],
    animated: true,
  },
  {
    id: "matrix",
    name: "Matrix",
    description: "Animated green code-grid backdrop",
    colors: ["#020805", "#22c55e"],
    animated: true,
  },
]

const THEME_KEY = "jarvis.theme.v1"

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === "string" && THEMES.some((t) => t.id === value)
}

export function loadTheme(): ThemeId {
  if (typeof window === "undefined") return "dark"
  try {
    const saved = window.localStorage.getItem(THEME_KEY)
    return isThemeId(saved) ? saved : "dark"
  } catch {
    return "dark"
  }
}

export function saveTheme(theme: ThemeId) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(THEME_KEY, theme)
  } catch {
    /* storage unavailable — theme still applies for this session */
  }
}

export function applyTheme(theme: ThemeId) {
  if (typeof document === "undefined") return
  const root = document.documentElement
  root.setAttribute("data-theme", theme)
  root.style.colorScheme = theme === "light" ? "light" : "dark"
}
