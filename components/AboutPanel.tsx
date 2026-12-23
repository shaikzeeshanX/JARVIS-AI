"use client"

import * as React from "react"
import {
  MAX_UPLOAD_FILES,
  MAX_UPLOAD_TOTAL_MB,
  UPLOAD_TYPES_LABEL,
} from "@/lib/uploadLimits"

export default function AboutPanel({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="About JARVIS"
        className="relative flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-edge bg-panel shadow-2xl animate-fade-up"
      >
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-edge px-5 py-4">
          <div className="min-w-0">
            {/* Founder name + published year at the very beginning of About */}
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-arc-bright">
              SHAIK ZEESAHN · Published 2026
            </p>
            <h2 className="mt-1 text-base font-semibold tracking-wide text-ink-100">
              About JARVIS
            </h2>
            <p className="mt-0.5 text-[11px] text-ink-500">
              Your personal AI assistant — how to use it
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close About JARVIS"
            className="shrink-0 rounded-lg p-2 text-ink-500 transition hover:bg-edge/50 hover:text-ink-200"
          >
            ✕
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 text-sm leading-6 text-ink-300">
          {/* Founder */}
          <section className="rounded-xl border border-arc/30 bg-arc/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-widest text-arc-bright">
                  Founder
                </p>
                <h3 className="mt-0.5 text-lg font-semibold tracking-wide text-ink-100">
                  SHAIK ZEESAHN
                </h3>
              </div>
              <span className="rounded-full border border-arc/30 bg-panel/60 px-3 py-1 font-mono text-[10px] uppercase tracking-widest text-arc-bright">
                Published 2026
              </span>
            </div>
            <p className="mt-2 text-xs leading-5 text-ink-400">
              The founder of the JARVIS AI assistant is <strong className="text-ink-200">SHAIK ZEESAHN</strong> in{" "}
              <strong className="text-ink-200">2026</strong>.
            </p>
          </section>

          <section>
            <h3 className="mb-2 font-semibold text-ink-100">What JARVIS can do</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {[
                ["💬", "Chat naturally", "Ask questions, brainstorm, explain topics and keep a conversation going."],
                ["🎙", "Voice conversation", "Talk with the microphone and let JARVIS read replies aloud."],
                ["📄", "Read your documents", "Upload files and ask JARVIS to summarize, search or answer from them."],
                ["🧠", "Remember your chats", "Conversation history is saved on this device and can be searched or pinned."],
              ].map(([icon, title, text]) => (
                <div key={title} className="rounded-xl border border-edge bg-void/40 p-3">
                  <p className="text-xs font-semibold text-ink-200">
                    <span className="mr-1.5">{icon}</span>
                    {title}
                  </p>
                  <p className="mt-1 text-[11px] leading-5 text-ink-500">{text}</p>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="mb-2 font-semibold text-ink-100">How to use JARVIS</h3>
            <ol className="space-y-2.5 text-xs leading-5 text-ink-400">
              <li className="flex gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-arc/30 bg-arc/10 font-mono text-[10px] text-arc-bright">1</span>
                <span><strong className="text-ink-200">Type in the chat bar</strong> at the bottom of the chat and press Enter (or tap Send). JARVIS replies in the conversation half.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-arc/30 bg-arc/10 font-mono text-[10px] text-arc-bright">2</span>
                <span><strong className="text-ink-200">Use voice:</strong> tap 🎤 in the chat bar to start recording, then tap ⏹ to finish and send. Tap 🔊 / 🔇 in the top bar to turn JARVIS&apos;s spoken replies on or off.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-arc/30 bg-arc/10 font-mono text-[10px] text-arc-bright">3</span>
                <span><strong className="text-ink-200">Upload files or a folder:</strong> click ＋ in the chat bar, then choose <strong className="text-ink-200">Upload files</strong> or <strong className="text-ink-200">Upload folder</strong>. JARVIS reads them into your private knowledge base so you can ask questions about them.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-arc/30 bg-arc/10 font-mono text-[10px] text-arc-bright">4</span>
                <span><strong className="text-ink-200">Ask about your uploads:</strong> try “summarize this file”, “what are the key points?” or ask about a specific document name. Use ＋ → <strong className="text-ink-200">Open knowledge base</strong> to see or remove uploaded documents.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-arc/30 bg-arc/10 font-mono text-[10px] text-arc-bright">5</span>
                <span><strong className="text-ink-200">Manage chats:</strong> open ☰ to search history, pin important chats to the top, open another chat or delete old ones.</span>
              </li>
              <li className="flex gap-2.5">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-arc/30 bg-arc/10 font-mono text-[10px] text-arc-bright">6</span>
                <span><strong className="text-ink-200">Personalize it:</strong> in ☰ → Settings choose the assistant language, a specific voice and volume. In ☰ → Theme choose Dark, Light, Aurora, Neon or Matrix.</span>
              </li>
            </ol>
          </section>

          <section>
            <h3 className="mb-2 font-semibold text-ink-100">Voice commands you can try</h3>
            <div className="flex flex-wrap gap-1.5">
              {[
                "choose files",
                "show history",
                "show my knowledge base",
                "stop",
                "voice off",
                "voice on",
                "clear the chat",
                "log out",
              ].map((cmd) => (
                <span
                  key={cmd}
                  className="rounded-md border border-edge bg-void/50 px-2 py-1 font-mono text-[10px] text-ink-400"
                >
                  “{cmd}”
                </span>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-edge bg-void/40 p-4">
            <h3 className="mb-2 font-semibold text-ink-100">Uploads &amp; chat limits</h3>
            <ul className="space-y-1.5 text-xs leading-5 text-ink-400">
              <li>• Supported upload types: {UPLOAD_TYPES_LABEL}. Old binary <code className="rounded bg-edge/70 px-1 text-ink-300">.ppt</code> files should be saved as <code className="rounded bg-edge/70 px-1 text-ink-300">.pptx</code> first.</li>
              <li>• Maximum <strong className="text-ink-200">{MAX_UPLOAD_FILES} files</strong> and <strong className="text-ink-200">{MAX_UPLOAD_TOTAL_MB} MB total</strong> per upload. Larger folders must be split into smaller batches.</li>
              <li>• JARVIS can make mistakes — double-check important facts, figures and decisions.</li>
              <li>• Answers are for general information and are not a substitute for professional advice.</li>
              <li>• Use JARVIS responsibly; do not use it for harmful, illegal or abusive requests.</li>
              <li>• Chats, document memory and settings stay private in this browser. Signing out wipes local user data after confirmation; theme and device settings are kept.</li>
            </ul>
          </section>
        </div>

        <footer className="flex shrink-0 justify-end border-t border-edge px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-arc px-4 py-2 text-xs font-semibold text-void transition hover:bg-arc-bright"
          >
            Got it
          </button>
        </footer>
      </div>
    </div>
  )
}
