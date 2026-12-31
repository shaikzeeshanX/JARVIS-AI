"use client"

import * as React from "react"
import { LANGUAGES, languageByCode, type JarvisSettings } from "@/lib/settings"
import {
  setPreferredVoice,
  setSpeechLanguage,
  setSpeechVolume,
  speak,
} from "@/lib/speech"

const PREVIEW_TEXT: Record<string, string> = {
  en: "Hello, I am JARVIS. How can I help you today?",
  hi: "नमस्ते, मैं जार्विस हूँ। मैं आपकी कैसे मदद कर सकता हूँ?",
  ur: "سلام، میں جاروس ہوں۔ میں آپ کی کیسے مدد کر سکتا ہوں؟",
  es: "Hola, soy JARVIS. ¿Cómo puedo ayudarte hoy?",
  fr: "Bonjour, je suis JARVIS. Comment puis-je vous aider aujourd'hui ?",
  de: "Hallo, ich bin JARVIS. Wie kann ich Ihnen heute helfen?",
  ar: "مرحباً، أنا جارفس. كيف يمكنني مساعدتك اليوم؟",
  zh: "你好，我是 JARVIS。今天我能帮你什么？",
  pt: "Olá, eu sou o JARVIS. Como posso ajudar você hoje?",
  ru: "Здравствуйте, я JARVIS. Чем я могу вам помочь сегодня?",
  ja: "こんにちは、JARVISです。今日はどのようにお手伝いできますか？",
}

export default function SettingsPanel({
  open,
  onClose,
  settings,
  onChange,
}: {
  open: boolean
  onClose: () => void
  settings: JarvisSettings
  onChange: (next: JarvisSettings) => void
}) {
  const [voices, setVoices] = React.useState<SpeechSynthesisVoice[]>([])

  React.useEffect(() => {
    if (!open || typeof window === "undefined" || !window.speechSynthesis) return
    const load = () => {
      const list = window.speechSynthesis.getVoices()
      const base = settings.language
      setVoices(
        [...list].sort((a, b) => {
          const aMatch = a.lang.toLowerCase().replace("_", "-").startsWith(base) ? 0 : 1
          const bMatch = b.lang.toLowerCase().replace("_", "-").startsWith(base) ? 0 : 1
          return aMatch - bMatch || a.name.localeCompare(b.name)
        })
      )
    }
    load()
    window.speechSynthesis.addEventListener("voiceschanged", load)
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load)
  }, [open, settings.language])

  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  // Mount deferral so the close animation can play before unmount.
  const [mounted, setMounted] = React.useState(open)
  const [closing, setClosing] = React.useState(false)
  React.useEffect(() => {
    if (open) {
      setMounted(true)
      setClosing(false)
    } else if (mounted) {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setMounted(false)
        setClosing(false)
      } else {
        setClosing(true)
        const t = window.setTimeout(() => {
          setMounted(false)
          setClosing(false)
        }, 260)
        return () => window.clearTimeout(t)
      }
    }
  }, [open, mounted])

  if (!mounted) return null

  const currentLang = languageByCode(settings.language)

  const handleLanguage = (code: string) => {
    const lang = languageByCode(code)
    const chosen = voices.find((v) => v.voiceURI === settings.voiceURI)
    const base = lang.speechLang.split("-")[0].toLowerCase()
    const keepVoice =
      chosen && chosen.lang.toLowerCase().replace("_", "-").startsWith(base)
        ? settings.voiceURI
        : ""
    onChange({ ...settings, language: code, voiceURI: keepVoice })
  }

  const preview = () => {
    setSpeechVolume(settings.volume)
    setPreferredVoice(settings.voiceURI)
    setSpeechLanguage(settings.language)
    void speak(PREVIEW_TEXT[settings.language] ?? PREVIEW_TEXT.en, { force: true })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className={`absolute inset-0 bg-black/65 backdrop-blur-sm transition-opacity duration-200 ${
          closing ? "opacity-0" : "opacity-100"
        }`}
        onClick={onClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="JARVIS settings"
        className={`relative w-full max-w-md rounded-2xl border border-edge bg-panel shadow-2xl ${
          closing
            ? "panel-anim animate-[panelOutCenter_240ms_ease-in_both]"
            : "animate-fade-up"
        }`}
      >
        <header className="flex items-center justify-between border-b border-edge px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold tracking-wide text-ink-100">
              ⚙ Settings
            </h2>
            <p className="text-[11px] text-ink-500">
              Assistant language, voice and volume
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-2 text-ink-500 transition hover:bg-edge/50 hover:text-ink-200"
          >
            ✕
          </button>
        </header>

        <div className="space-y-5 p-5">
          {/* Language */}
          <label className="block">
            <span className="mb-2 block text-[11px] font-semibold uppercase tracking-widest text-ink-500">
              Language
            </span>
            <select
              value={settings.language}
              onChange={(e) => handleLanguage(e.target.value)}
              className="w-full rounded-xl border border-edge bg-void/60 px-3 py-2.5 text-sm text-ink-200 outline-none transition focus:border-arc/50"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name} — {l.english}
                </option>
              ))}
            </select>
            <p className="mt-1.5 text-[11px] text-ink-600">
              JARVIS replies in {currentLang.english}, and prefers a matching voice.
            </p>
          </label>

          {/* Voice */}
          <label className="block">
            <span className="mb-2 block text-[11px] font-semibold uppercase tracking-widest text-ink-500">
              Assistant voice
            </span>
            <select
              value={settings.voiceURI}
              onChange={(e) => onChange({ ...settings, voiceURI: e.target.value })}
              className="w-full rounded-xl border border-edge bg-void/60 px-3 py-2.5 text-sm text-ink-200 outline-none transition focus:border-arc/50"
            >
              <option value="">Auto — match the selected language</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang}){v.default ? " · default" : ""}
                </option>
              ))}
            </select>
            {voices.length === 0 && (
              <p className="mt-1.5 text-[11px] text-ink-600">
                Loading voices… If none appear, your browser may not expose speech voices.
              </p>
            )}
          </label>

          {/* Volume */}
          <label className="block">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-ink-500">
                Volume
              </span>
              <span className="font-mono text-[11px] text-arc-bright">
                {Math.round(settings.volume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={Math.round(settings.volume * 100)}
              onChange={(e) =>
                onChange({ ...settings, volume: Number(e.target.value) / 100 })
              }
              className="w-full cursor-pointer accent-arc"
            />
            <div className="mt-1 flex justify-between text-[10px] text-ink-600">
              <span>Muted</span>
              <span>Loud</span>
            </div>
          </label>

          <div className="flex items-center justify-between gap-3 border-t border-edge pt-4">
            <button
              type="button"
              onClick={preview}
              className="rounded-xl border border-arc/30 bg-arc/10 px-3.5 py-2 text-xs font-medium text-arc-bright transition hover:border-arc/50 hover:bg-arc/20"
            >
              🔊 Preview voice
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl bg-arc px-4 py-2 text-xs font-semibold text-void transition hover:bg-arc-bright"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
