"use client"

import * as React from "react"
import Sidebar from "@/components/Sidebar"
import ChatView from "@/components/ChatView"
import MessageInput from "@/components/MessageInput"
import JarvisOrb from "@/components/JarvisOrb"
import KnowledgePanel from "@/components/KnowledgePanel"
import SettingsPanel from "@/components/SettingsPanel"
import AboutPanel from "@/components/AboutPanel"
import HelpPanel from "@/components/HelpPanel"
import LoginTerminal from "@/components/LoginTerminal"
import AccountPopover from "@/components/AccountPopover"
import type { Conversation, DocExcerpt, Message, Source } from "@/lib/types"
import {
  loadConversations,
  newConversation,
  saveConversations,
  titleFrom,
  uid,
} from "@/lib/store"
import { allDocs, putDoc } from "@/lib/db"
import {
  clearAccountHint,
  clearLocalUserData,
  loadAccountHint,
  runCleanSlateOnce,
  saveAccountHint,
  type AccountHint,
} from "@/lib/account"
import { chunkText, retrieve } from "@/lib/chunk"
import {
  detectCommand,
  type CommandIntent,
} from "@/lib/commands"
import {
  setMuted,
  setPreferredVoice,
  setSpeechLanguage,
  setSpeechVolume,
  speak,
  speakRemainder,
  stopSpeaking,
  useSpeakingState,
} from "@/lib/speech"
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type JarvisSettings,
} from "@/lib/settings"
import {
  MAX_UPLOAD_FILES,
  MAX_UPLOAD_TOTAL_BYTES,
  MAX_UPLOAD_TOTAL_MB,
  UPLOAD_ACCEPT,
  UPLOAD_TYPES_LABEL,
} from "@/lib/uploadLimits"
import {
  applyTheme,
  loadTheme,
  saveTheme,
  type ThemeId,
} from "@/lib/theme"

/**
 * JARVIS — voice-first, Linux-style.
 *
 * Everything happens by talking to JARVIS: it opens the file picker, opens
 * history, starts and stops conversations on command. There are no visible
 * upload buttons or history shortcuts — the interface only listens.
 */

/** Turn an error response into the message the user should read. */
async function readError(res: Response): Promise<string> {
  const raw = await res.text().catch(() => "")
  if (!raw) return "Request failed."
  try {
    const data = JSON.parse(raw)
    if (data && typeof data.error === "string") return data.error
  } catch {
    /* plain-text error — use it as-is */
  }
  return raw
}

const PROFANE_WORDS = new Set([
  "fuck",
  "fucking",
  "fucked",
  "fucker",
  "motherfucker",
  "shit",
  "shitty",
  "bitch",
  "bitchy",
  "bastard",
  "asshole",
  "arsehole",
  "dick",
  "dickhead",
  "cunt",
  "piss",
])
const FILLER_WORDS = new Set([
  "you",
  "u",
  "your",
  "yours",
  "me",
  "it",
  "this",
  "that",
  "the",
  "a",
  "an",
  "to",
  "for",
  "of",
  "is",
  "are",
  "was",
  "were",
  "will",
  "just",
  "please",
  "very",
  "really",
  "so",
  "hey",
  "hi",
  "hello",
])

/**
 * Rude/frustrated words beyond strong profanity — insults and venting
 * phrasing. Any of these with little real content gets a calm reply.
 */
const RUDE_WORDS = new Set([
  "stupid",
  "idiot",
  "idiotic",
  "moron",
  "dumb",
  "fool",
  "foolish",
  "useless",
  "trash",
  "garbage",
  "suck",
  "sucks",
  "sucky",
  "hate",
  "annoying",
  "irritating",
  "frustrating",
  "wtf",
  "stfu",
  "damn",
  "hell",
  "bloody",
  "shutup",
])
const ABUSIVE_REPLIES = [
  "I hear you. Let's reset this moment: what can I help you with right now?",
  "That sounded frustrating. Tell me what you needed and I'll try again properly.",
  "No hard feelings here. What were you trying to get done? I'll focus on that.",
  "You're right to expect better from me. Give me another go — what did you want to ask?",
  "Easy — no anger from my side. I'm still here to help; what do you need?",
  "I hear the frustration. Give me another chance — what's the task?",
]
const UNCLEAR_REPLIES = [
  "Sorry, I didn't catch that — could you say it again?",
  "Hmm, I missed that one. Mind saying it once more?",
  "I didn't quite get that — one more time, please?",
]

function isGibberishWords(words: string[]): boolean {
  if (words.length === 0) return false
  // Same token repeated over and over ("blah blah blah blah").
  if (words.length >= 4 && new Set(words).size === 1) return true
  if (words.length > 3) return false
  const ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm"]
  return words.some((w) => {
    if (w.length >= 4 && ROWS.some((row) => row.includes(w))) return true
    if (w.length >= 8 && !/[aeiou]/.test(w)) return true
    if (/(.)\1{3,}/.test(w)) return true
    return false
  })
}

/**
 * Rubbish/rude input in ANY phrasing — profanity, insults, venting, or
 * gibberish (e.g. "fuck u", "you are stupid", "asdfghjkl") — gets a calm,
 * varied local reply (rotating by `variant`): never angry back, never
 * fear, never links, never a technical error, and never sent to the AI.
 * Sentences with real content plus a swear word still go to the AI.
 */
function abusiveOnlyReply(text: string, variant = 0): string | null {
  const t = text.trim()
  if (!t) return null
  if (!/[\p{L}\p{N}]/u.test(t)) {
    return UNCLEAR_REPLIES[Math.abs(variant) % UNCLEAR_REPLIES.length]
  }
  const words = t.toLowerCase().match(/[\p{L}]+/gu) ?? []
  if (isGibberishWords(words)) {
    return UNCLEAR_REPLIES[Math.abs(variant) % UNCLEAR_REPLIES.length]
  }
  const rude = words.filter(
    (w) => PROFANE_WORDS.has(w) || RUDE_WORDS.has(w)
  )
  if (rude.length === 0) return null
  const meaningful = words.filter(
    (w) =>
      !PROFANE_WORDS.has(w) && !RUDE_WORDS.has(w) && !FILLER_WORDS.has(w)
  )
  if (meaningful.length > 1) return null
  return ABUSIVE_REPLIES[Math.abs(variant) % ABUSIVE_REPLIES.length]
}

/** Research entry splash: the founder name holds the full page, then the
 *  research chat appears. Exit fades faster than entry (per motion rules). */
function ResearchSplash() {
  const [leaving, setLeaving] = React.useState(false)
  React.useEffect(() => {
    const t = window.setTimeout(() => setLeaving(true), 1700)
    return () => window.clearTimeout(t)
  }, [])
  return (
    <div
      role="status"
      aria-label="Opening research session"
      className={`fixed inset-0 z-[90] flex items-center justify-center bg-void transition-opacity duration-300 ${
        leaving ? "opacity-0" : "opacity-100"
      }`}
    >
      <div className="flex flex-col items-center gap-5 px-6 text-center">
        <div className="session-fx-line animate-[sessionLineIn_0.6s_ease_both]">
          <JarvisOrb size={88} busy research />
        </div>
        <div
          className="session-fx-line animate-[sessionLineIn_0.7s_ease_both] font-mono text-[11px] uppercase tracking-[0.45em] text-emerald-300/80"
          style={{ animationDelay: "150ms" }}
        >
          Founder
        </div>
        <div
          className="session-fx-line animate-[sessionLineIn_0.7s_ease_both] font-mono text-2xl font-bold tracking-[0.3em] text-ink-100 sm:text-4xl"
          style={{ animationDelay: "350ms" }}
        >
          SHAIK&nbsp;ZEESHAN
        </div>
        <div
          className="session-fx-line h-px w-56 animate-[sessionLineIn_0.6s_ease_both] bg-gradient-to-r from-transparent via-emerald-300/70 to-transparent"
          style={{ animationDelay: "650ms" }}
        />
        <div
          className="session-fx-line animate-[sessionLineIn_0.6s_ease_both] font-mono text-[11px] uppercase tracking-[0.4em] text-emerald-300"
          style={{ animationDelay: "850ms" }}
        >
          Research session
        </div>
      </div>
    </div>
  )
}

/** Full-screen session transition: reactor + staged lines + progress bar.
 *  Boot grows the bar (session opening); shutdown drains it (closing). */
function SessionFxOverlay({
  fx,
}: {
  fx: { kind: "boot" | "shutdown"; username?: string }
}) {
  const boot = fx.kind === "boot"
  const lines = boot
    ? [
        "Verifying identity…",
        `Session opened${fx.username ? ` — welcome, ${fx.username}` : ""}`,
      ]
    : ["Closing session…", "Signing out safely…", "Session closed."]
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-void/95 backdrop-blur-sm animate-[sessionOverlayIn_0.25s_ease_both]">
      <div className="flex flex-col items-center gap-5 px-6 text-center">
        <div
          className={boot ? "" : "opacity-60 saturate-50 transition-opacity duration-700"}
        >
          <JarvisOrb size={104} busy={boot} />
        </div>
        <div className="space-y-1.5 font-mono text-[13px]">
          {lines.map((line, i) => (
            <div
              key={line}
              className="session-fx-line animate-[sessionLineIn_0.5s_ease_both] text-ink-200"
              style={{ animationDelay: `${150 + i * 350}ms` }}
            >
              {line}
            </div>
          ))}
        </div>
        <div className="h-1 w-52 overflow-hidden rounded-full bg-edge/60">
          <div
            className={`session-fx-bar h-full w-full origin-left rounded-full ${
              boot
                ? "bg-arc animate-[sessionBarGrow_1.3s_ease_both]"
                : "bg-orange-400 animate-[sessionBarDrain_1.2s_ease_both]"
            }`}
          />
        </div>
        <div className="font-mono text-[10px] uppercase tracking-[0.3em] text-ink-500">
          {boot ? "Jarvis session" : "Session closed"}
        </div>
      </div>
    </div>
  )
}

export default function Home() {
  const [conversations, setConversations] = React.useState<Conversation[]>([])
  const [activeId, setActiveId] = React.useState<string | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [voiceOn, setVoiceOn] = React.useState(true)
  const [mode, setMode] = React.useState<
    "unknown" | "ollama" | "live" | "offline"
  >("unknown")
  const [sidebarOpen, setSidebarOpen] = React.useState(false)
  const [kbOpen, setKbOpen] = React.useState(false)
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  const [helpOpen, setHelpOpen] = React.useState(false)
  const [aboutOpen, setAboutOpen] = React.useState(false)
  const [signOutOpen, setSignOutOpen] = React.useState(false)
  const [switchOpen, setSwitchOpen] = React.useState(false)
  const [terminalOpen, setTerminalOpen] = React.useState(false)
  const [terminalHint, setTerminalHint] = React.useState<
    "terminal" | "add" | "switch"
  >("terminal")
  const [chatOpen, setChatOpen] = React.useState(true)
  const [settings, setSettings] = React.useState<JarvisSettings>(DEFAULT_SETTINGS)
  const [settingsLoaded, setSettingsLoaded] = React.useState(false)
  const [theme, setTheme] = React.useState<ThemeId>("dark")
  const [themeLoaded, setThemeLoaded] = React.useState(false)
  const [uploading, setUploading] = React.useState(false)
  const [uploadError, setUploadError] = React.useState("")
  const [docCount, setDocCount] = React.useState(0)
  const [auth, setAuth] = React.useState<
    "loading" | "gate" | "lock" | "in" | "reset"
  >("loading")
  const [resetToken, setResetToken] = React.useState<string | null>(null)
  const resetHandledRef = React.useRef(false)
  const [sessionUser, setSessionUser] = React.useState<string | null>(null)
  const [sessionEmail, setSessionEmail] = React.useState<string | null>(null)
  const [aiNotice, setAiNotice] = React.useState(false)
  /** Session open (boot) / close (shutdown) transition overlay. */
  const [sessionFx, setSessionFx] = React.useState<{
    kind: "boot" | "shutdown"
    username?: string
  } | null>(null)
  const sessionFxTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  /** Research session (entered only via /open ~research): deeper answers,
   *  always-research backend, light-green voice theme. */
  const [researchMode, setResearchMode] = React.useState(false)
  const researchModeRef = React.useRef(false)
  const [researchSplash, setResearchSplash] = React.useState(false)
  const researchSplashTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  const [memReady, setMemReady] = React.useState(false)
  // Presence layout by default: JARVIS's cube keeps the right side of the
  // screen during a typed conversation too, not only when you speak.
  const [split, setSplit] = React.useState(true)
  // True while the voice layer is reading a reply aloud.
  const speaking = useSpeakingState()
  // True while continuous mic listening is on (drives the light-blue reactor).
  const [micListening, setMicListening] = React.useState(false)
  // Live mic level 0..1 — cube brightens to light blue only while speaking.
  const [voiceLevel, setVoiceLevel] = React.useState(0)
  const loadedRef = React.useRef(false)
  const sessionUserRef = React.useRef<string | null>(null)
  sessionUserRef.current = sessionUser
  const authRef = React.useRef(auth)
  authRef.current = auth
  const memLoadedRef = React.useRef(false)
  // Rotates calm replies for rubbish/abusive input so they stay fresh.
  const abusiveCountRef = React.useRef(0)
  // Abort machinery
  const abortRef = React.useRef(false)
  const stopRequestedRef = React.useRef(false)
  // Set while JARVIS's file picker is open; next upload = picker flow.
  const filesPromptRef = React.useRef(0)
  const activeIdRef = React.useRef<string | null>(null)
  activeIdRef.current = activeId

  // ── One-time clean slate: wipe old device data so JARVIS starts fresh ──
  React.useEffect(() => {
    runCleanSlateOnce()
  }, [])

  /**
   * Shared post-auth handoff for lock/gate, email link and terminal account
   * switching. Switching to a different account keeps the device account list
   * (+ settings/theme) but wipes the previous user's chats/documents first.
   */
  const enterSignedInAccount = React.useCallback((user?: AccountHint | null) => {
    const storeHint = loadAccountHint()
    const previousName = sessionUserRef.current ?? storeHint?.username ?? null
    const target: AccountHint | null =
      user ??
      (storeHint?.username
        ? storeHint
        : previousName
          ? { username: previousName, email: storeHint?.email }
          : null)
    if (!target?.username) {
      setTerminalOpen(false)
      return
    }

    const changing =
      !!previousName &&
      previousName.toLowerCase() !== target.username.toLowerCase()
    if (changing) {
      // Make sure the previous account is remembered for /switch before the
      // old local workspace is cleared.
      if (storeHint?.username) saveAccountHint(storeHint)
      clearLocalUserData({ keepAccounts: true })
      const fresh = newConversation()
      setConversations([fresh])
      setActiveId(fresh.id)
      activeIdRef.current = fresh.id
      setChatOpen(true)
      setKbOpen(false)
      setSettingsOpen(false)
      setAboutOpen(false)
      setUploadError("")
      filesPromptRef.current = 0
      setDocCount(0)
      setBusy(false)
      // Cancel any stream still running for the previous account.
      abortRef.current = true
      stopRequestedRef.current = true
      stopSpeaking()
    }

    saveAccountHint(target)
    setSessionUser(target.username)
    setSessionEmail(target.email ?? storeHint?.email ?? null)
    memLoadedRef.current = false
    setMemReady(false)
    setAiNotice(true)
    setTerminalOpen(false)
    setSwitchOpen(false)
    // Fresh chat on every open (not while already in): previous chats stay
    // in history; the present session starts empty until the first message.
    if (!changing && authRef.current !== "in") {
      const reusableEmpty = conversationsRef.current.find(
        (c) => c.messages.length === 0
      )
      if (reusableEmpty) {
        setActiveId(reusableEmpty.id)
      } else {
        const fresh = newConversation()
        setConversations((prev) => [fresh, ...prev])
        setActiveId(fresh.id)
        activeIdRef.current = fresh.id
      }
    }
    // Session-open animation: reactor boot + progress, then the dashboard.
    if (sessionFxTimerRef.current) clearTimeout(sessionFxTimerRef.current)
    setSessionFx({ kind: "boot", username: target.username })
    sessionFxTimerRef.current = setTimeout(() => setSessionFx(null), 1500)
    setAuth("in")
  }, [])

  // ── Session check — the server owns authentication ─────────
  // A valid cookie does NOT skip the terminal: on every fresh open the
  // user must re-enter their password (Linux-style lock screen). If the
  // cookie expired but this device remembers the account name, the lock
  // screen still asks only for the exact password.
  React.useEffect(() => {
    let alive = true

    const useRememberedAccount = () => {
      const hint = loadAccountHint()
      if (hint) {
        setSessionUser(hint.username)
        setSessionEmail(hint.email ?? null)
        setAuth("lock")
      } else {
        setAuth("gate")
      }
    }

    // Same-tab navigation (e.g. tapping a reset email link while JARVIS is
    // already open on phone/desktop) only changes the URL hash — the mount
    // effect does not rerun, so load the new token here instead of keeping
    // the stale (already used) one.
    const onHashChange = () => {
      try {
        const rawHash = window.location.hash.replace(/^#/, "")
        const tok = new URLSearchParams(rawHash).get("jarvis-reset-password")
        if (!tok) return
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${window.location.search}`
        )
        resetHandledRef.current = true
        setResetToken(tok)
        setAuth("reset")
      } catch {
        /* ignore malformed hash */
      }
    }
    window.addEventListener("hashchange", onHashChange)

    const run = async () => {
      // Password-reset link from the email: fragment token → reset screen.
      // Checked first and never auto-signs in — the user sets a new password
      // and then unlocks with it normally.
      let resetTok: string | null = null
      try {
        const rawHash = window.location.hash.replace(/^#/, "")
        resetTok = new URLSearchParams(rawHash).get("jarvis-reset-password")
        if (resetTok) {
          window.history.replaceState(
            null,
            "",
            `${window.location.pathname}${window.location.search}`
          )
        }
      } catch {
        resetTok = null
      }
      if (resetHandledRef.current) {
        // StrictMode remount in dev: hash already consumed — stay on reset.
        setAuth("reset")
        return
      }
      if (resetTok) {
        if (!alive) return
        resetHandledRef.current = true
        setResetToken(resetTok)
        setAuth("reset")
        return
      }

      // One-click sign-in from the notification email link. The token lives in
      // the URL fragment so it is never sent to the server in access logs.
      let emailToken: string | null = null
      try {
        const rawHash = window.location.hash.replace(/^#/, "")
        emailToken = new URLSearchParams(rawHash).get("jarvis-email-login")
        if (emailToken) {
          window.history.replaceState(
            null,
            "",
            `${window.location.pathname}${window.location.search}`
          )
        }
      } catch {
        emailToken = null
      }

      if (emailToken) {
        try {
          const res = await fetch("/api/auth/email-login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token: emailToken }),
          })
          if (!alive) return
          if (res.ok) {
            const data = await res.json().catch(() => ({}))
            const name = data?.user?.username ?? null
            const mail = data?.user?.email ?? null
            if (name) {
              enterSignedInAccount({ username: name, email: mail ?? undefined })
              return
            }
          }
        } catch {
          /* invalid/expired link — fall through to the normal lock screen */
        }
        if (!alive) return
      }

      try {
        const r = await fetch("/api/auth/me", { cache: "no-store" })
        if (!alive) return
        if (r.ok) {
          const data = await r.json().catch(() => ({}))
          const name = data?.user?.username ?? null
          const mail = data?.user?.email ?? null
          if (name) {
            saveAccountHint({ username: name, email: mail })
            setSessionUser(name)
            setSessionEmail(mail)
            setAuth("lock")
          } else {
            useRememberedAccount()
          }
        } else {
          useRememberedAccount()
        }
      } catch {
        if (alive) useRememberedAccount()
      }
    }

    void run()
    return () => {
      alive = false
      window.removeEventListener("hashchange", onHashChange)
    }
  }, [enterSignedInAccount])

  // Show a brief JARVIS AI sign-in notification after unlocking.
  React.useEffect(() => {
    if (auth !== "in" || !aiNotice) return
    const timer = window.setTimeout(() => setAiNotice(false), 6000)
    return () => window.clearTimeout(timer)
  }, [auth, aiNotice])

  /** Sign out + wipe this device's local user data, back to the fresh gate.
   *  Plays the session-close animation first, then signs out. */
  const signOut = React.useCallback(() => {
    if (sessionFxTimerRef.current) clearTimeout(sessionFxTimerRef.current)
    stopSpeaking()
    setSessionFx({
      kind: "shutdown",
      username: sessionUserRef.current ?? undefined,
    })
    sessionFxTimerRef.current = setTimeout(() => {
      clearAccountHint()
      filesPromptRef.current = 0
      setKbOpen(false)
      setSettingsOpen(false)
      setAboutOpen(false)
      setSignOutOpen(false)
      setSwitchOpen(false)
      setTerminalOpen(false)
      setMicListening(false)
      setVoiceLevel(0)
      setChatOpen(true)
      researchModeRef.current = false
      setResearchMode(false)
      setAiNotice(false)
      setUploadError("")
      setMemReady(false)
      memLoadedRef.current = false
      abortRef.current = true
      stopRequestedRef.current = true
      setBusy(false)
      void fetch("/api/auth/logout", { method: "POST" })
        .catch(() => {})
        .finally(() => {
          clearLocalUserData()
          const fresh = newConversation()
          setConversations([fresh])
          setActiveId(fresh.id)
          activeIdRef.current = fresh.id
          setSessionUser(null)
          setSessionEmail(null)
          setAuth("gate")
          setSessionFx(null)
        })
    }, 1400)
  }, [])

  /** Download the active conversation as a Markdown file. */
  const exportActiveChat = React.useCallback(() => {
    const convo =
      conversations.find((c) => c.id === activeIdRef.current) ??
      conversations[0]
    if (!convo || convo.messages.length === 0) return
    const lines: string[] = [
      "# JARVIS Chat",
      "",
      `Exported: ${new Date().toLocaleString()}`,
      "",
    ]
    for (const m of convo.messages) {
      lines.push(m.role === "user" ? "## You" : "## JARVIS", "", m.content, "")
      if (m.sources && m.sources.length > 0) {
        lines.push(
          "Sources:",
          "",
          ...m.sources.map((s, i) => `${i + 1}. [${s.title}](${s.url})`),
          ""
        )
      }
    }
    const blob = new Blob([lines.join("\n")], {
      type: "text/markdown;charset=utf-8",
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `jarvis-chat-${new Date().toISOString().slice(0, 10)}.md`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }, [conversations])

  const openFilePicker = React.useCallback(() => {
    filesPromptRef.current = Date.now()
    const input = document.getElementById("jarvis-file-picker") as HTMLInputElement | null
    input?.click()
  }, [])

  const openFolderPicker = React.useCallback(() => {
    filesPromptRef.current = Date.now()
    const input = document.getElementById("jarvis-folder-picker") as HTMLInputElement | null
    input?.click()
  }, [])

  React.useEffect(() => {
    // The header toggle is a mute switch: audio off, reading still advances.
    setMuted(!voiceOn)
  }, [voiceOn])

  // ── Settings: language, voice and volume ──────────────────
  React.useEffect(() => {
    const loaded = loadSettings()
    setSettings(loaded)
    setSpeechVolume(loaded.volume)
    setPreferredVoice(loaded.voiceURI)
    setSpeechLanguage(loaded.language)
    setSettingsLoaded(true)
  }, [])

  React.useEffect(() => {
    if (!settingsLoaded) return
    saveSettings(settings)
    setSpeechVolume(settings.volume)
    setPreferredVoice(settings.voiceURI)
    setSpeechLanguage(settings.language)
  }, [settings, settingsLoaded])

  // ── Theme: dark, light and animated backdrops ──────────────
  React.useEffect(() => {
    const saved = loadTheme()
    setTheme(saved)
    applyTheme(saved)
    setThemeLoaded(true)
  }, [])

  React.useEffect(() => {
    if (!themeLoaded) return
    saveTheme(theme)
    applyTheme(theme)
  }, [theme, themeLoaded])

  // Close sign-out / switch confirmations with Escape.
  React.useEffect(() => {
    if (!signOutOpen && !switchOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSignOutOpen(false)
        setSwitchOpen(false)
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [signOutOpen, switchOpen])

  // ── Restore history on first paint ─────────────────────────
  React.useEffect(() => {
    const stored = loadConversations()
    if (stored.length > 0) {
      setConversations(stored)
      setActiveId(stored[0].id)
    } else {
      const c = newConversation()
      setConversations([c])
      setActiveId(c.id)
    }
    loadedRef.current = true
  }, [])

  // ── Persist on every change ────────────────────────────────
  React.useEffect(() => {
    if (loadedRef.current) saveConversations(conversations)
  }, [conversations])

  // ── Per-user server memory: pull after unlock/switch, push debounced ──
  React.useEffect(() => {
    if (auth !== "in" || memLoadedRef.current) return
    memLoadedRef.current = true
    let alive = true
    fetch("/api/memory", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!alive || !Array.isArray(data?.conversations)) return
        const remote = data.conversations as Conversation[]
        if (remote.length === 0) return
        const byId = new Map(remote.map((c) => [c.id, c]))
        // Local newer copy wins for the same id.
        for (const c of conversationsRef.current) {
          const r = byId.get(c.id)
          if (!r || (c.updatedAt ?? 0) >= (r.updatedAt ?? 0)) byId.set(c.id, c)
        }
        const merged = [...byId.values()].sort(
          (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
        )
        setConversations(merged)
        // Keep the current (fresh) session if it survived the merge —
        // reopening JARVIS starts a new chat, history stays in the list.
        setActiveId((current) =>
          current && byId.has(current) ? current : merged[0].id
        )
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setMemReady(true)
      })
    return () => {
      alive = false
    }
  }, [auth, sessionUser])

  const memTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)
  React.useEffect(() => {
    if (auth !== "in" || !loadedRef.current || !memReady) return
    if (memTimerRef.current) clearTimeout(memTimerRef.current)
    memTimerRef.current = setTimeout(() => {
      void fetch("/api/memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversations }),
      }).catch(() => {})
    }, 2500)
    return () => {
      if (memTimerRef.current) clearTimeout(memTimerRef.current)
    }
  }, [conversations, auth, memReady])

  const active = conversations.find((c) => c.id === activeId) ?? null

  const patchActive = (fn: (c: Conversation) => Conversation) => {
    setConversations((prev) => prev.map((c) => (c.id === activeIdRef.current ? fn(c) : c)))
  }

  // ── A locally-handled command reply, spoken immediately ────
  const runLocal = React.useCallback(
    (say: string, opts: { intent?: CommandIntent; forceSpeech?: boolean; silent?: boolean } = {}) => {
      const id = uid()
      patchActive((c) => ({
        ...c,
        messages: [
          ...c.messages,
          {
            id,
            role: "assistant" as const,
            content: say,
            createdAt: Date.now(),
            intent: opts.intent?.kind,
          },
        ],
        updatedAt: Date.now(),
      }))
      if (!opts.silent && say) {
        // A forced line ("Voice off.") is spoken even as the reader mutes.
        void speak(say, { force: opts.forceSpeech === true })
      }
      return id
    },
    []
  )

  /** Enter research mode via the founder-name splash (command-only entry). */
  const enterResearchMode = () => {
    if (researchModeRef.current) {
      runLocal("Already in research mode. Type /close ~research to exit.")
      return
    }
    if (researchSplashTimerRef.current)
      clearTimeout(researchSplashTimerRef.current)
    setResearchSplash(true)
    researchSplashTimerRef.current = setTimeout(() => {
      researchModeRef.current = true
      setResearchMode(true)
      setResearchSplash(false)
      // Fresh research chat on every entry — research history stays
      // separate from normal chat history.
      const reusable = conversationsRef.current.find(
        (c) => c.research && c.messages.length === 0
      )
      if (reusable) {
        setActiveId(reusable.id)
        activeIdRef.current = reusable.id
      } else {
        const fresh = { ...newConversation(), research: true }
        setConversations((prev) => [fresh, ...prev])
        setActiveId(fresh.id)
        activeIdRef.current = fresh.id
      }
      setChatOpen(true)
      runLocal(
        "Research session open. I'll answer with deeper, source-backed detail."
      )
    }, 2100)
  }

  const exitResearchMode = () => {
    if (!researchModeRef.current) {
      runLocal("Research mode is not active. Type /open ~research to enter.")
      return
    }
    researchModeRef.current = false
    setResearchMode(false)
    // Fresh normal chat on exit — normal/research histories stay separate.
    const reusableNormal = conversationsRef.current.find(
      (c) => !c.research && c.messages.length === 0
    )
    if (reusableNormal) {
      setActiveId(reusableNormal.id)
      activeIdRef.current = reusableNormal.id
    } else {
      const fresh = newConversation()
      setConversations((prev) => [fresh, ...prev])
      setActiveId(fresh.id)
      activeIdRef.current = fresh.id
    }
    setChatOpen(true)
    runLocal("Research mode closed — back to normal chat.")
  }

  // ── Local commands (the terminal builtins) ─────────────────
  const runCommand = React.useCallback(
    (intent: CommandIntent): boolean => {
      switch (intent.kind) {
        case "stop":
          if (abortRef.current) stopRequestedRef.current = true
          stopSpeaking()
          if (!abortRef.current) runLocal("Stopped.", { intent })
          return true

        case "voice-on":
          stopSpeaking()
          setVoiceOn(true)
          runLocal("Voice on. I'm listening.", { intent, forceSpeech: true })
          return true

        case "voice-off":
          setVoiceOn(false)
          runLocal("Voice off. I'll keep it quiet from here.", {
            intent,
            forceSpeech: true,
          })
          return true

        case "history": {
          setSidebarOpen(true)
          const list = conversationsRef.current
          const lines = list
            .slice(0, 8)
            .map(
              (c, i) =>
                `${i + 1}. ${c.title} — ${c.messages.length} message${c.messages.length === 1 ? "" : "s"}`
            )
            .join("\n")
          const current = activeRef.current
          const say =
            `Here is our chat history, sir. ` +
            (current
              ? `You are now in "${current.title}". `
              : "") +
            (list.length > 0
              ? `You have ${list.length} conversation${list.length === 1 ? "" : "s"}:\n${lines}\nSay "open chat history" any time to see them on screen.`
              : "The history is empty so far.")
          runLocal(say, { intent })
          return true
        }

        case "files": {
          runLocal(intent.say ?? "Opening the file picker.", { intent, silent: true })
          openFilePicker()
          return true
        }

        case "library": {
          setKbOpen(true)
          const docs = docsRef.current
          const say =
            docs.length > 0
              ? `Opening the knowledge base. You have ${docs.length} item${
                  docs.length === 1 ? "" : "s"
                }: ${docs.map((d) => d.name).join(", ")}. Say "choose files" to add more.`
              : `The knowledge base is empty. Say "choose files" and pick something for me to learn.`
          runLocal(say, { intent })
          return true
        }

        case "clear": {
          const fresh = { ...newConversation(), research: researchModeRef.current }
          setConversations((prev) => [fresh, ...prev])
          setActiveId(fresh.id)
          const say = intent.say ?? "Conversation cleared."
          patchActiveTo(fresh.id, say, intent)
          void speak(say)
          return true
        }

        case "research-open": {
          enterResearchMode()
          return true
        }

        case "research-close": {
          exitResearchMode()
          return true
        }

        case "logout": {
          runLocal(intent.say ?? "Signing out.", { intent, forceSpeech: true })
          window.setTimeout(signOut, 500)
          return true
        }
      }
      return false
    },
    [signOut, openFilePicker]
  )

  // Helpers used inside runCommand (stable refs)
  const conversationsRef = React.useRef<Conversation[]>([])
  conversationsRef.current = conversations
  const activeRef = React.useRef<Conversation | null>(null)
  activeRef.current = active
  const docsRef = React.useRef<Array<{ name: string }>>([])
  React.useEffect(() => {
    void allDocs().then((d) => {
      docsRef.current = d
      setDocCount(d.length)
    })
  }, [docCount])

  const patchActiveTo = React.useCallback(
    (conversationId: string, say: string, intent?: CommandIntent) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === conversationId
            ? {
                ...c,
                messages: [
                  ...c.messages,
                  {
                    id: uid(),
                    role: "assistant" as const,
                    content: say,
                    createdAt: Date.now(),
                    intent: intent?.kind,
                  },
                ],
                updatedAt: Date.now(),
              }
            : c
        )
      )
    },
    []
  )

  // ── The main send path ─────────────────────────────────────
  const send = async (text: string) => {
    // 0) `open ~terminal` in chat opens the account terminal overlay.
    const terminalCmd = text
      .trim()
      .replace(/^\/+|\/+$/g, "")
      .replace(/~/g, "")
      .replace(/\s+/g, " ")
      .toLowerCase()
    if (
      terminalCmd === "open terminal" ||
      terminalCmd === "open the terminal" ||
      terminalCmd === "open terminal page" ||
      terminalCmd === "terminal"
    ) {
      stopSpeaking()
      setSidebarOpen(false)
      setTerminalHint("terminal")
      setTerminalOpen(true)
      return
    }

    // Every user message appears in chat — commands and rubbish/abusive
    // words included (shown as sent, never swallowed).
    const addUserBubble = () =>
      patchActive((c) => ({
        ...c,
        messages: [
          ...c.messages,
          {
            id: uid(),
            role: "user" as const,
            content: text,
            createdAt: Date.now(),
          },
        ],
        updatedAt: Date.now(),
      }))

    // 1) Local command? Checked FIRST so "stop"/"quit" work mid-stream.
    const intent = detectCommand(text)
    if (intent) {
      addUserBubble()
      runCommand(intent)
      return
    }

    // 1b) Rubbish/abusive-only words: calm, varied local reply, no AI call.
    const abusiveReply = abusiveOnlyReply(text, abusiveCountRef.current++)
    if (abusiveReply) {
      setChatOpen(true)
      addUserBubble()
      runLocal(abusiveReply)
      return
    }

    if (!active || busy) return

    setChatOpen(true)
    stopSpeaking()
    abortRef.current = false
    stopRequestedRef.current = false

    const userMsg: Message = {
      id: uid(),
      role: "user",
      content: text,
      createdAt: Date.now(),
    }
    const assistantId = uid()
    const assistantMsg: Message = {
      id: assistantId,
      role: "assistant",
      content: "",
      createdAt: Date.now(),
    }

    const history = [...active.messages, userMsg]
    patchActive((c) => ({
      ...c,
      title: c.messages.length === 0 ? titleFrom(text) : c.title,
      messages: [...history, assistantMsg],
      updatedAt: Date.now(),
    }))
    setBusy(true)

    // Retrieve relevant excerpts from the private library — client-side, so
    // only these snippets ever leave the browser.
    let context: DocExcerpt[] = []
    try {
      const library = await allDocs()
      if (library.length > 0) {
        const indexed = library.map((d) => ({ name: d.name, text: d.text }))
        context = retrieve(text, indexed, 4, 4000).map((e) => ({
          doc: e.doc,
          text: e.text,
        }))
        // Generic questions like "summarize this file" or "what is it about?"
        // may share no keywords with the document. Fall back to the latest
        // documents so JARVIS can still read and explain them.
        const asksAboutLibrary =
          /\b(?:file|files|document|documents?|docs?|pdf|pptx?|ppt|word|slides?|presentation|upload(?:ed)?|attachment|library|summari[sz]e|summary|overview|memori[sz]e[ds]?|learn(?:ed)?|contents?|notes?)\b/i.test(
            text
          ) ||
          /\b(?:about|from|in)\s+(?:it|this|that|them|these|those)\b/i.test(text) ||
          /\bwhat does (?:it|this|that) say\b/i.test(text)
        if (context.length === 0 && asksAboutLibrary) {
          const recent = [...library]
            .sort((a, b) => b.createdAt - a.createdAt)
            .slice(0, 2)
          context = recent
            .flatMap((d) =>
              chunkText(d.text)
                .slice(0, 2)
                .map((chunk) => ({ doc: d.name, text: chunk }))
            )
            .slice(0, 4)
        }
      }
    } catch {
      context = []
    }

    // Voice state for this response
    let spoken = 0
    let spokenStarted = false

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          research: researchMode ? "always" : "auto",
          ...(researchMode ? { maxTokens: 4096 } : {}),
          context,
          language: settings.language,
          messages: history.map((m) => ({ role: m.role, content: m.content })),
        }),
      })

      const headerMode = res.headers.get("x-jarvis-mode")
      if (headerMode === "ollama" || headerMode === "live") setMode(headerMode)
      else if (headerMode === "offline") setMode("offline")

      if (!res.ok || !res.body) {
        throw new Error(await readError(res))
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let acc = ""
      let headerParsed = false
      let sources: Source[] = []
      let docNames: string[] = []

      const apply = (content: string, done = false) => {
        patchActive((c) => ({
          ...c,
          messages: c.messages.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content,
                  sources: sources.length > 0 ? sources : undefined,
                  docs: docNames.length > 0 ? docNames : undefined,
                }
              : m
          ),
          ...(done ? { updatedAt: Date.now() } : {}),
        }))
      }

      for (;;) {
        if (abortRef.current || stopRequestedRef.current) {
          try {
            await reader.cancel()
          } catch {
            /* already closed */
          }
          break
        }
        const { done, value } = await reader.read()
        if (done) break
        acc += decoder.decode(value, { stream: true })

        // First line of the stream is a JSON header carrying sources + docs.
        if (!headerParsed) {
          const nl = acc.indexOf("\n")
          if (nl >= 0) {
            try {
              const header = JSON.parse(acc.slice(0, nl))
              if (Array.isArray(header?.sources)) sources = header.sources
              if (Array.isArray(header?.docs)) docNames = header.docs
            } catch {
              /* not a header — treat as content */
            }
            acc = acc.slice(nl + 1)
            headerParsed = true
          }
        }

        // Voice: start talking at the first complete sentence, then feed
        // sentence-by-sentence while the rest is still streaming. This runs
        // even while muted — the reader keeps the progress cursor moving.
        // Buffer ~110 chars before speaking so the voice flows continuously
        // instead of stopping mid-sentence waiting for the next tokens.
        // (Short replies are spoken whole at flush time, below.)
        if (!spokenStarted && acc.trim().length > 110) {
          spokenStarted = true
          spoken = speakRemainder(acc, spoken, { reset: true })
        } else if (spokenStarted && !stopRequestedRef.current) {
          spoken = speakRemainder(acc, spoken)
        }

        apply(acc)
      }

      const finalText =
        acc.trim() || "I couldn't produce a response. Please try again."
      const wasStopped = stopRequestedRef.current

      patchActive((c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: finalText,
                sources: sources.length > 0 ? sources : undefined,
                docs: docNames.length > 0 ? docNames : undefined,
              }
            : m
        ),
        updatedAt: Date.now(),
      }))

      // Read whatever is left — unless JARVIS was stopped mid-reply.
      if (!wasStopped) {
        if (!spokenStarted) void speak(finalText)
        else if (spoken < finalText.length) {
          speakRemainder(finalText, spoken, { flush: true })
        }
      }
    } catch (err) {
      // Users only ever see a short apology — never provider names, model
      // names, env vars, URLs or HTTP codes (those stay in server logs).
      const rawMessage =
        err instanceof Error && err.message ? err.message.slice(0, 300) : ""
      const message =
        /^sorry/i.test(rawMessage) || /^i couldn't/i.test(rawMessage)
          ? rawMessage
          : "Sorry — I couldn't reply just now. Please try again in a moment."
      patchActive((c) => ({
        ...c,
        messages: c.messages.map((m) =>
          m.id === assistantId ? { ...m, content: message } : m
        ),
      }))
    } finally {
      abortRef.current = false
      stopRequestedRef.current = false
      setBusy(false)
    }
  }

  // Voice-first: the first spoken line flips JARVIS into "presence" mode —
  // he moves to the right of the screen, conversation takes the left.
  const sendVoiceLine = (text: string) => {
    setSplit(true)
    void send(text)
  }

  const newChat = () => {
    stopSpeaking()
    setChatOpen(true)
    const c = { ...newConversation(), research: researchModeRef.current }
    setConversations((prev) => [c, ...prev])
    setActiveId(c.id)
  }

  const selectChat = (id: string) => {
    stopSpeaking()
    setChatOpen(true)
    setActiveId(id)
  }

  const deleteChat = (id: string) => {
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== id)
      if (next.length === 0) {
        const c = { ...newConversation(), research: researchModeRef.current }
        setActiveId(c.id)
        return [c]
      }
      if (id === activeId) setActiveId(next[0].id)
      return next
    })
  }

  const togglePinChat = (id: string) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, pinned: !c.pinned, updatedAt: Date.now() } : c
      )
    )
  }

  // ── The picker flow: plus menu or "choose files" ───────────
  const uploadFiles = async (files: File[]) => {
    const fromPicker = Date.now() - filesPromptRef.current < 90_000
    filesPromptRef.current = 0
    if (uploading || files.length === 0) return

    setUploadError("")

    if (files.length > MAX_UPLOAD_FILES) {
      const message =
        `You selected ${files.length} files. JARVIS can accept up to ${MAX_UPLOAD_FILES} files per upload. ` +
        `Please split the folder into smaller batches and try again.`
      setUploadError(message)
      if (fromPicker) runLocal(message, {})
      return
    }

    const totalBytes = files.reduce((sum, f) => sum + f.size, 0)
    if (totalBytes > MAX_UPLOAD_TOTAL_BYTES) {
      const totalMb = (totalBytes / (1024 * 1024)).toFixed(1)
      const message =
        `Those files total ${totalMb} MB. The maximum is ${MAX_UPLOAD_TOTAL_MB} MB per upload. ` +
        `Please split the folder into smaller batches or choose fewer/smaller files and try again.`
      setUploadError(message)
      if (fromPicker) runLocal(message, {})
      return
    }

    setUploading(true)
    try {
      const form = new FormData()
      for (const f of files) form.append("files", f)

      const res = await fetch("/api/parse", { method: "POST", body: form })
      if (!res.ok) throw new Error(await readError(res))
      const data = await res.json()

      let added = 0
      const addedNames: string[] = []
      const failed: string[] = []
      for (const f of data.files ?? []) {
        if (f.ok && f.text) {
          await putDoc({
            id: uid(),
            name: f.name,
            kind: "document",
            chars: f.chars,
            text: f.text,
            createdAt: Date.now(),
          })
          added++
          addedNames.push(f.name)
        } else {
          failed.push(f.name)
        }
      }

      setDocCount((await allDocs()).length)

      if (failed.length > 0) {
        setUploadError(
          `Couldn't read ${failed.length} file${failed.length === 1 ? "" : "s"}: ${failed.join(", ")}. ` +
            `Supported types: ${UPLOAD_TYPES_LABEL}.`
        )
      }

      if (!fromPicker) return // silent background upload

      setKbOpen(true) // show JARVIS what it just received

      if (added > 0) {
        const names = addedNames.join(", ")
        const say =
          `Received ${added} file${added === 1 ? "" : "s"}: ${names}. ` +
          `I've added them to the knowledge base. What would you like to know about them?`
        runLocal(say, {})
      } else {
        const message =
          `I couldn't read ${failed.length} of those files — only ${UPLOAD_TYPES_LABEL} are supported. ` +
          `For an old .ppt, save it as .pptx and upload again.`
        setUploadError(message)
        runLocal(message, {})
      }
    } catch (err) {
      const message =
        err instanceof Error && err.message ? err.message : "I couldn't reach the parser."
      console.error("Upload failed:", err)
      setUploadError(message)
      if (fromPicker) runLocal(`Upload failed — ${message}`, {})
    } finally {
      setUploading(false)
    }
  }

  // Ctrl/Cmd+K → new chat
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        newChat()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const statusText =
    mode === "live"
      ? "AI ONLINE"
      : mode === "ollama"
        ? "LOCAL AI"
        : mode === "offline"
          ? "AI OFFLINE"
          : "STARTING…"

  const statusColor =
    mode === "live"
      ? "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.8)]"
      : mode === "ollama"
        ? "bg-arc-bright shadow-[0_0_10px_rgba(92,200,255,0.8)]"
        : mode === "offline"
          ? "bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8)]"
          : "bg-ink-500"

  // ── Auth gate ───────────────────────────────────────────────
  if (auth === "loading") {
    return (
      <main className="flex h-screen items-center justify-center bg-void">
        <div className="flex flex-col items-center gap-4">
          <JarvisOrb size={72} busy />
          <span className="font-mono text-xs tracking-wide text-ink-500">
            verifying session…
          </span>
        </div>
      </main>
    )
  }
  if (auth === "gate" || auth === "lock") {
    return (
      <LoginTerminal
        mode={auth}
        username={sessionUser ?? undefined}
        email={sessionEmail}
        onAuth={enterSignedInAccount}
        onSwitchAccount={signOut}
        onForgotPassword={() => {
          // Lock → gate for the reset flow, WITHOUT wiping local data
          // (unlike sign-out/switch-account).
          setSessionUser(null)
          setSessionEmail(null)
          setAuth("gate")
        }}
      />
    )
  }

  // ── Password reset (from the emailed link) ────────────────────
  if (auth === "reset") {
    return (
      <LoginTerminal
        mode="reset"
        token={resetToken ?? undefined}
        onAuth={enterSignedInAccount}
        onResetDone={() => {
          setResetToken(null)
          setSessionUser(null)
          setSessionEmail(null)
          setAuth("gate")
        }}
      />
    )
  }

  // ── In-app account terminal (open ~terminal / add / switch) ──
  if (terminalOpen) {
    return (
      <>
        {sessionFx && <SessionFxOverlay fx={sessionFx} />}
        <LoginTerminal
          mode="gate"
          username={sessionUser ?? undefined}
          email={sessionEmail}
          startHint={terminalHint}
          onAuth={enterSignedInAccount}
          onBack={() => setTerminalOpen(false)}
          onSwitchAccount={signOut}
          onOpenResearch={() => {
            setTerminalOpen(false)
            enterResearchMode()
          }}
          onCloseResearch={() => {
            setTerminalOpen(false)
            exitResearchMode()
          }}
        />
      </>
    )
  }

  return (
    <main className="relative isolate flex h-screen overflow-hidden">
      {sessionFx && <SessionFxOverlay fx={sessionFx} />}
      {researchSplash && <ResearchSplash />}
      {/* Theme backdrop (animated for Aurora / Neon / Matrix) */}
      <div className="jarvis-backdrop pointer-events-none absolute inset-0 -z-10" aria-hidden="true" />

      {/* Brief JARVIS AI sign-in notification */}
      {aiNotice && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed right-4 top-16 z-[80] w-[min(22rem,calc(100vw-2rem))] animate-fade-up"
        >
          <div className="flex items-start gap-2.5 rounded-xl border border-arc/30 bg-panel/95 px-3.5 py-2.5 shadow-2xl backdrop-blur">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-arc/30 bg-arc/10 text-xs text-arc-bright">
              ✦
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-arc-bright">
                JARVIS AI · Notification
              </p>
              <p className="mt-0.5 truncate text-xs text-ink-200">
                Signed in as {sessionUser || "your account"}
              </p>
              <p className="mt-0.5 truncate text-[10px] text-ink-500">
                {sessionEmail || "Ready to help"}
              </p>
            </div>
          </div>
        </div>
      )}

      <Sidebar
        conversations={conversations.filter((c) => !!c.research === researchMode)}
        activeId={activeId}
        onNew={newChat}
        onSelect={selectChat}
        onDelete={deleteChat}
        onTogglePin={togglePinChat}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenAbout={() => setAboutOpen(true)}
        onOpenHelp={() => setHelpOpen(true)}
        onOpenKnowledgeBase={() => setKbOpen(true)}
        onOpenTerminal={() => {
          setTerminalHint("terminal")
          setTerminalOpen(true)
        }}
        onExportChat={exportActiveChat}
        canExport={(active?.messages.length ?? 0) > 0}
        onSignOut={() => setSignOutOpen(true)}
        collapsed={!sidebarOpen}
        theme={theme}
        onThemeChange={setTheme}
        username={sessionUser}
        email={sessionEmail}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* ── Top bar ─────────────────────────────────────── */}
        <header className="relative z-40 flex h-14 shrink-0 items-center gap-3 border-b border-edge bg-panel/50 px-4 backdrop-blur">
          <button
            onClick={() => setSidebarOpen((s) => !s)}
            className="rounded-lg p-2 text-ink-400 transition hover:bg-edge/50 hover:text-ink-200"
            aria-label="Toggle sidebar"
          >
            ☰
          </button>

          <div className="flex items-center gap-2">
            <JarvisOrb size={34} busy={busy} speaking={speaking} listening={micListening} voiceLevel={voiceLevel} research={researchMode} />
            <span className="font-semibold tracking-wide text-ink-100">
              JARVIS
            </span>
          </div>

          <div className="ml-2 hidden items-center gap-2 rounded-full border border-edge bg-void/60 px-3 py-1.5 sm:flex">
            <span
              className={`h-2 w-2 rounded-full ${statusColor} ${busy ? "animate-pulse-soft" : ""}`}
            />
            <span className="font-mono text-[10px] tracking-widest text-ink-400">
              {statusText}
            </span>
          </div>

          {(active?.messages.length ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => setChatOpen((o) => !o)}
              aria-label={chatOpen ? "Close chat panel" : "Open chat panel"}
              title={chatOpen ? "Close chat" : "Open chat"}
              className="ml-1 flex shrink-0 items-center gap-1.5 rounded-full border border-edge bg-void/60 px-3 py-1.5 text-[11px] font-medium text-ink-300 transition hover:border-arc/40 hover:text-ink-100"
            >
              <span aria-hidden="true">{chatOpen ? "✕" : "💬"}</span>
              {chatOpen ? "Close chat" : "Open chat"}
            </button>
          )}

          <div className="flex-1" />

          <AccountPopover
            username={sessionUser}
            email={sessionEmail}
            onAddAccount={() => {
              stopSpeaking()
              setSidebarOpen(false)
              setTerminalHint("add")
              setTerminalOpen(true)
            }}
            onSwitchAccount={() => setSwitchOpen(true)}
            onSignOut={() => setSignOutOpen(true)}
          />

          <button
            onClick={() => {
              const next = !voiceOn
              setVoiceOn(next)
              if (next) void speak("Voice on.")
            }}
            title={voiceOn ? "Voice on — say “be quiet” to mute" : "Muted — say “voice on” to unmute"}
            className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition ${
              voiceOn
                ? "border-arc/40 bg-arc/10 text-arc-bright hover:bg-arc/20"
                : "border-edge text-ink-500 hover:text-ink-300"
            }`}
          >
            {voiceOn ? "🔊" : "🔇"}
          </button>

        </header>

        {/* ── Chat + voice interface (50 / 50 split) ──────── */}
        <ChatView
          messages={active?.messages ?? []}
          busy={busy}
          speaking={speaking}
          listening={micListening}
          voiceLevel={voiceLevel}
          research={researchMode}
          split={split}
          chatOpen={chatOpen}
          composer={
            <MessageInput
              onSend={send}
              onVoiceSend={sendVoiceLine}
              onPickFiles={openFilePicker}
              onPickFolder={openFolderPicker}
              onOpenLibrary={() => setKbOpen(true)}
              busy={busy}
              speaking={speaking}
              onListeningChange={(active) => {
                setMicListening(active)
                if (!active) setVoiceLevel(0)
              }}
              onVoiceLevel={setVoiceLevel}
              voiceLevel={voiceLevel}
              research={researchMode}
              lastAssistantText={
                [...(active?.messages ?? [])]
                  .reverse()
                  .find((m) => m.role === "assistant")?.content ?? ""
              }
              voiceOn={voiceOn}
              uploading={uploading}
              uploadError={uploadError}
              onDismissUploadError={() => setUploadError("")}
              language={settings.language}
            />
          }
        />

        {/* File picker — opened from the ＋ menu or "choose files" */}
        <input
          id="jarvis-file-picker"
          type="file"
          multiple
          accept={UPLOAD_ACCEPT}
          className="hidden"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ""
            if (files.length > 0) void uploadFiles(files)
            else filesPromptRef.current = 0
          }}
        />

        {/* Folder picker — same 10-file / 4 MB batch limits apply */}
        <input
          id="jarvis-folder-picker"
          type="file"
          multiple
          className="hidden"
          ref={(el) => {
            if (!el) return
            el.setAttribute("webkitdirectory", "")
            el.setAttribute("directory", "")
          }}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? [])
            e.target.value = ""
            if (files.length > 0) void uploadFiles(files)
            else filesPromptRef.current = 0
          }}
        />
      </div>

      <KnowledgePanel
        open={kbOpen}
        onClose={() => setKbOpen(false)}
        uploading={uploading}
        count={docCount}
        onCountChange={setDocCount}
      />

      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onChange={setSettings}
      />

      <AboutPanel open={aboutOpen} onClose={() => setAboutOpen(false)} />

      <HelpPanel open={helpOpen} onClose={() => setHelpOpen(false)} />

      {/* Switch-account confirmation — requires moving to the terminal */}
      {switchOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => setSwitchOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm switch account in terminal"
            className="relative w-full max-w-sm rounded-2xl border border-edge bg-panel p-5 shadow-2xl animate-fade-up"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-arc/30 bg-arc/10 text-arc-bright">
                <svg
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m16 3 4 4-4 4" />
                  <path d="M20 7H7a3 3 0 0 0-3 3" />
                  <path d="m8 21-4-4 4-4" />
                  <path d="M4 17h13a3 3 0 0 0 3-3" />
                </svg>
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-ink-100">
                  Allow account switch in terminal?
                </h2>
                <p className="mt-1.5 text-xs leading-5 text-ink-500">
                  JARVIS will open the terminal login page. Type{" "}
                  <span className="font-mono text-ink-300">/switch ~acc/</span>{" "}
                  to list the other accounts saved on this device,{" "}
                  <span className="font-mono text-ink-300">/select ~1/</span> to
                  choose one, then{" "}
                  <span className="font-mono text-ink-300">/password &lt;password&gt;/</span>{" "}
                  to verify it. Type{" "}
                  <span className="font-mono text-ink-300">/back/</span> to return
                  to {sessionUser || "your current account"} at any time.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSwitchOpen(false)}
                className="rounded-xl border border-edge px-4 py-2 text-xs text-ink-300 transition hover:bg-edge/40 hover:text-ink-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setSwitchOpen(false)
                  stopSpeaking()
                  setSidebarOpen(false)
                  setTerminalHint("switch")
                  setTerminalOpen(true)
                }}
                className="rounded-xl bg-arc px-4 py-2 text-xs font-semibold text-void transition hover:bg-arc-bright"
              >
                Open terminal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sign-out confirmation — never sign out on a single click */}
      {signOutOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => setSignOutOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm sign out"
            className="relative w-full max-w-sm rounded-2xl border border-edge bg-panel p-5 shadow-2xl animate-fade-up"
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-base">
                🔒
              </div>
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-ink-100">
                  Sign out of JARVIS?
                </h2>
                <p className="mt-1.5 text-xs leading-5 text-ink-500">
                  You will need to enter your exact password again to unlock this
                  device. Your theme and device settings stay saved, while local
                  chat data is cleared after signing out.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSignOutOpen(false)}
                className="rounded-xl border border-edge px-4 py-2 text-xs text-ink-300 transition hover:bg-edge/40 hover:text-ink-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setSignOutOpen(false)
                  signOut()
                }}
                className="rounded-xl bg-red-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-red-400"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
