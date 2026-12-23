export interface LanguageOption {
  code: string
  /** Native display name. */
  name: string
  /** English name used in prompts. */
  english: string
  /** BCP-47 tag for speech synthesis. */
  speechLang: string
}

export const LANGUAGES: LanguageOption[] = [
  { code: "en", name: "English", english: "English", speechLang: "en-US" },
  { code: "hi", name: "हिन्दी", english: "Hindi", speechLang: "hi-IN" },
  { code: "ur", name: "اردو", english: "Urdu", speechLang: "ur-PK" },
  { code: "es", name: "Español", english: "Spanish", speechLang: "es-ES" },
  { code: "fr", name: "Français", english: "French", speechLang: "fr-FR" },
  { code: "de", name: "Deutsch", english: "German", speechLang: "de-DE" },
  { code: "ar", name: "العربية", english: "Arabic", speechLang: "ar-SA" },
  { code: "zh", name: "中文", english: "Chinese (Simplified)", speechLang: "zh-CN" },
  { code: "pt", name: "Português", english: "Portuguese", speechLang: "pt-BR" },
  { code: "ru", name: "Русский", english: "Russian", speechLang: "ru-RU" },
  { code: "ja", name: "日本語", english: "Japanese", speechLang: "ja-JP" },
]

export interface JarvisSettings {
  /** Language code from LANGUAGES. */
  language: string
  /** Speech output volume, 0–1. */
  volume: number
  /** Preferred SpeechSynthesisVoice.voiceURI; empty = auto. */
  voiceURI: string
}

export const DEFAULT_SETTINGS: JarvisSettings = {
  language: "en",
  volume: 1,
  voiceURI: "",
}

const SETTINGS_KEY = "jarvis.settings.v1"

export function languageByCode(code: string): LanguageOption {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0]
}

export function loadSettings(): JarvisSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY)
    if (!raw) return DEFAULT_SETTINGS
    const parsed = JSON.parse(raw) as Partial<JarvisSettings>
    const language =
      typeof parsed.language === "string" && LANGUAGES.some((l) => l.code === parsed.language)
        ? parsed.language
        : DEFAULT_SETTINGS.language
    const volume =
      typeof parsed.volume === "number" && Number.isFinite(parsed.volume)
        ? Math.max(0, Math.min(1, parsed.volume))
        : DEFAULT_SETTINGS.volume
    const voiceURI = typeof parsed.voiceURI === "string" ? parsed.voiceURI : ""
    return { language, volume, voiceURI }
  } catch {
    return DEFAULT_SETTINGS
  }
}

export function saveSettings(settings: JarvisSettings) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
  } catch {
    /* storage unavailable — settings still apply for this session */
  }
}
