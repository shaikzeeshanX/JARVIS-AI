"use client"

import * as React from "react"

const VOICE_COMMANDS: Array<[string, string]> = [
  ["Tap mic, speak, tap ■", "Record a voice note — your words appear in chat, then JARVIS replies"],
  ["“Choose files”", "Open the file picker to upload documents"],
  ["“Show my knowledge base”", "Open your saved documents"],
  ["“Show history”", "Open your chat list"],
  ["“Voice off” / “Voice on”", "Mute or unmute JARVIS's spoken replies"],
  ["“Stop chat”", "End the voice session"],
  ["“Clear chat”", "Start a fresh conversation"],
  ["“Log out”", "Sign out"],
]

const TERMINAL_COMMANDS: Array<[string, string]> = [
  ["create acc <name> password <password> gmail <email>", "Create a new account (at the sign-in gate)"],
  ["login <name|gmail> password <password>", "Sign in"],
  ["reset password <gmail>", "Email a secure password-reset link (same as: forgot password)"],
  ["help", "List terminal commands"],
  ["fastfetch", "Show the JARVIS star reactor"],
  ["clear", "Clear the terminal screen"],
  ["/switch · /select · /password · /back", "Account terminal shortcuts"],
]

const BAR_COMMANDS: Array<[string, string]> = [
  ["＋ button", "Upload files or a folder, or open the knowledge base"],
  ["🎤 then ■", "Voice note: speak, then tap the square to send"],
  ["Type + Enter", "Send a message (Shift + Enter = new line)"],
  ["Sidebar", "Chats, About, Theme, Help, Settings and sign out"],
  ["/open ~research", "Enter research session — deeper answers, green theme"],
  ["/close ~research", "Exit research session back to normal chat"],
]

function Section({
  title,
  rows,
}: {
  title: string
  rows: Array<[string, string]>
}) {
  return (
    <section>
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-ink-500">
        {title}
      </h3>
      <div className="space-y-3">
        {rows.map(([cmd, desc]) => (
          <div key={cmd} className="space-y-1">
            <span className="inline-block rounded-md border border-edge bg-void/60 px-2 py-1 font-mono text-[11px] text-arc-bright">
              {cmd}
            </span>
            <p className="text-xs leading-5 text-ink-400">{desc}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

export default function HelpPanel({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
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

  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [open, onClose])

  if (!mounted) return null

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
        aria-label="JARVIS help and commands"
        className={`relative max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-edge bg-panel shadow-2xl ${
          closing
            ? "panel-anim animate-[panelOutCenter_240ms_ease-in_both]"
            : "animate-fade-up"
        }`}
      >
        <header className="flex items-center justify-between border-b border-edge px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold tracking-wide text-ink-100">
              ❓ Help &amp; commands
            </h2>
            <p className="text-[11px] text-ink-500">
              Type them, say them, or tap them.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close help"
            className="rounded-lg p-2 text-ink-500 transition hover:bg-edge/50 hover:text-ink-200"
          >
            ✕
          </button>
        </header>

        <div className="space-y-6 p-5">
          <Section title="Voice (mic)" rows={VOICE_COMMANDS} />
          <Section title="Terminal (sign-in gate)" rows={TERMINAL_COMMANDS} />
          <Section title="Chat bar" rows={BAR_COMMANDS} />
          <p className="rounded-xl border border-edge bg-void/50 px-3.5 py-2.5 text-[11px] leading-5 text-ink-500">
            Tip: type{" "}
            <span className="font-mono text-arc-bright">help</span> in the
            sign-in terminal anytime to list its commands there too.
          </p>
        </div>
      </div>
    </div>
  )
}
