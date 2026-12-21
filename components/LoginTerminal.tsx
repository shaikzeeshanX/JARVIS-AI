"use client"

import * as React from "react"
import { saveAccountHint, type AccountHint } from "@/lib/account"

/**
 * JARVIS secure entry — a complete Linux-style terminal.
 *
 *   mode="gate"  → fresh device / signed out. The terminal shows a
 *                  fastfetch-style star reactor for JARVIS and accepts the
 *                  commands:
 *                    create acc <username> password <password> gmail <gmail>
 *                    login <username|gmail> password <password>
 *                  (plus help, fastfetch, clear, whoami).
 *
 *   mode="lock"  → this device already knows the account (session cookie or
 *                  remembered username hint). Closing the tab or shutting the
 *                  monitor only asks for the EXACT password again; the server
 *                  re-verifies it on every fresh open.
 *
 * Password input is passed through untouched: letters, numbers, spaces and
 * symbols are all significant (no trimming anywhere). Passwords are never
 * stored client-side — only the signed HttpOnly session cookie survives a
 * successful unlock.
 */

type Mode = "gate" | "lock"

type LineKind =
  | "cmd"
  | "ok"
  | "err"
  | "dim"
  | "accent"
  | "white"
  | "warn"
  | "success"

type TermLine = { text: string; kind?: LineKind }

const CLASSES: Record<LineKind, string> = {
  cmd: "text-white",
  ok: "text-[#4a9eff]",
  err: "text-red-400",
  dim: "text-slate-500",
  accent: "text-[#4a9eff]",
  white: "text-white",
  warn: "text-orange-400",
  success: "text-emerald-400",
}

/* ─────────────────────── JARVIS STAR REACTOR ─────────────────────── */

type Tone = "outer" | "mid" | "inner" | "core" | "space"
type LogoRun = { text: string; tone: Tone }

const TONE_CLASS: Record<Tone, string> = {
  outer: "text-[#4a9eff]",
  mid: "text-[#7cc7ff]",
  inner: "text-[#ff9f43]",
  core: "text-white",
  space: "",
}

/**
 * Fastfetch logo built purely out of stars: an arc-reactor/orb drawn with
 * concentric rings of `*`. Computed once at module load, then run-length
 * encoded so each row is only a handful of spans.
 */
const LOGO_ROWS: LogoRun[][] = (() => {
  const W = 45
  const H = 21
  const cx = (W - 1) / 2
  const cy = (H - 1) / 2
  const rows: LogoRun[][] = []

  for (let y = 0; y < H; y++) {
    const runs: LogoRun[] = []
    let currentTone: Tone = "space"
    let currentText = ""

    for (let x = 0; x < W; x++) {
      const dx = x - cx
      const dy = (y - cy) * 2.2
      const r = Math.hypot(dx, dy)

      let tone: Tone = "space"
      if (Math.abs(r - 21.5) < 1.0) tone = "outer"
      else if (Math.abs(r - 15.5) < 0.85) tone = "mid"
      else if (r < 8 && r > 4.5) tone = "inner"
      else if (r <= 2.5) tone = "core"

      const ch = tone === "space" ? " " : "*"
      if (tone === currentTone) {
        currentText += ch
      } else {
        if (currentText) runs.push({ text: currentText, tone: currentTone })
        currentTone = tone
        currentText = ch
      }
    }
    if (currentText) runs.push({ text: currentText, tone: currentTone })
    rows.push(runs)
  }
  return rows
})()

const PALETTE = [
  "bg-[#4a9eff]",
  "bg-[#5cc8ff]",
  "bg-[#ff9f43]",
  "bg-emerald-400",
  "bg-yellow-300",
  "bg-red-400",
]

const JarvisFastfetch = React.memo(function JarvisFastfetch({
  status,
}: {
  status: string
}) {
  const [minutes, setMinutes] = React.useState(0)

  React.useEffect(() => {
    const started = Date.now()
    setMinutes(0)
    const id = window.setInterval(() => {
      setMinutes(Math.floor((Date.now() - started) / 60_000))
    }, 30_000)
    return () => window.clearInterval(id)
  }, [])

  const infoRows: Array<[string, React.ReactNode]> = [
    ["OS", "JARVIS OS 0.5.0 linux x86_64"],
    ["Host", "JARVIS Personal AI Terminal"],
    ["Kernel", "jarvis-core 6.0.0-star"],
    ["Uptime", `${Math.floor(minutes / 60)} hours, ${minutes % 60} mins`],
    ["Shell", "jarvis-sh 1.0"],
    ["Terminal", "jarvis-tty1"],
    ["CPU", "Neural Core x8 @ 4.20GHz"],
    ["GPU", "Arc Reactor (Star Core)"],
    ["Memory", "512MiB / 8192MiB"],
    ["Disk", "/dev/knowledge (private)"],
    ["Locale", "en_US.UTF-8"],
    ["Theme", "jarvis-dark"],
    [
      "Status",
      <span key="status" className="text-[#ff9f43]">
        {status}
      </span>,
    ],
  ]

  return (
    <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
      {/* Star reactor */}
      <div
        className="shrink-0 select-none overflow-hidden font-mono text-[8.5px] leading-[1.02] tracking-[-0.02em] drop-shadow-[0_0_8px_rgba(74,158,255,0.35)] sm:text-[10px]"
        aria-label="JARVIS star reactor logo"
      >
        {LOGO_ROWS.map((runs, y) => (
          <div key={y} className="whitespace-pre">
            {runs.map((run, x) => (
              <span key={x} className={TONE_CLASS[run.tone] || undefined}>
                {run.text}
              </span>
            ))}
          </div>
        ))}
      </div>

      {/* Fastfetch info column */}
      <div className="min-w-0 flex-1 select-none font-mono text-[11px] leading-[17.5px]">
        <div className="font-semibold text-[#4a9eff]">jarvis@jarvis</div>
        <div className="text-slate-600">----------------</div>
        {infoRows.map(([key, value]) => (
          <div key={key} className="break-words">
            <span className="text-[#4a9eff]">{key}</span>
            <span className="text-slate-500">: </span>
            <span className="text-slate-200">{value}</span>
          </div>
        ))}
        <div className="mt-2 flex items-center gap-1">
          {PALETTE.map((c, i) => (
            <span key={i} className={`h-2.5 w-4 ${c}`} />
          ))}
        </div>
      </div>
    </div>
  )
})

/* ─────────────────────────── TERMINAL CHROME ─────────────────────────── */

function TerminalFrame({
  title,
  footer,
  busy,
  children,
  screenRef,
  onScreenClick,
}: {
  title: string
  footer: string
  busy?: boolean
  children: React.ReactNode
  screenRef: React.RefObject<HTMLDivElement>
  onScreenClick?: () => void
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-black p-2 sm:p-5">
      <div className="flex h-[min(95vh,900px)] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#4a9eff]/70 bg-black shadow-[0_0_60px_rgba(74,158,255,0.09)]">
        {/* Title bar — Linux terminal window */}
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#4a9eff]/50 bg-[#0a0604] px-3 select-none">
          <div className="flex items-center gap-2.5">
            <span
              className={`h-3 w-3 rounded-full bg-orange-500 ${
                busy ? "animate-pulse-soft" : ""
              }`}
            />
            <span className="font-mono text-[11.5px] text-white">{title}</span>
          </div>
          <div className="flex items-center gap-4 font-mono text-[12px] text-slate-600">
            <span className="hover:text-slate-300" aria-hidden="true">
              —
            </span>
            <span className="hover:text-slate-300" aria-hidden="true">
              □
            </span>
            <span className="hover:text-red-400" aria-hidden="true">
              ✕
            </span>
          </div>
        </div>

        {/* Screen */}
        <div
          ref={screenRef}
          onClick={onScreenClick}
          className="flex-1 overflow-y-auto px-4 py-4 font-mono text-[13px] leading-6 sm:px-5 sm:text-[13.5px] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded [&::-webkit-scrollbar-thumb]:bg-orange-900/70"
        >
          {children}
        </div>

        {/* Status bar */}
        <div className="flex h-7 shrink-0 items-center justify-between border-t border-[#4a9eff]/40 bg-[#0a0604] px-3 font-mono text-[10px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <span
              className={`h-1.5 w-1.5 rounded-full bg-orange-500 ${
                busy ? "animate-pulse-soft" : ""
              }`}
            />
            {footer}
          </span>
          <span className="hidden text-slate-600 sm:inline">
            PBKDF2-SHA256 · 150k · HttpOnly session
          </span>
        </div>
      </div>
    </div>
  )
}

function Prompt({
  user,
  host,
  path = "~",
}: {
  user: string
  host: string
  path?: string
}) {
  return (
    <span className="shrink-0">
      <span className="text-[#4a9eff]">
        {user}@{host}
      </span>
      <span className="text-slate-500">:</span>
      <span className="text-[#ff9f43]">{path}</span>
      <span className="text-slate-400">$</span>
      {"\u00A0"}
    </span>
  )
}

/* ─────────────────────────── COMMAND PARSING ─────────────────────────── */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,24}$/

/**
 * create acc <username> password <anything> gmail <email>
 * - password is captured exactly (letters, numbers, spaces, symbols).
 * - the last " gmail <email>" wins so a password may itself contain words.
 */
const CREATE_RE =
  /^\s*create\s+(?:acc|account)\s+(\S+)\s+password[ \t]+(.+)[ \t]+gmail[ \t]+([^\s@]+@[^\s@]+\.[^\s@]{2,})\s*$/i

/**
 * login <username|gmail> password <anything>
 */
const LOGIN_RE =
  /^\s*(?:login|sign\s*in|signin)\s+(\S+)\s+password[ \t]+(.+)$/i

function maskSecret(value: string): string {
  return "•".repeat(Math.max(8, Math.min(value.length, 20)))
}

/** Hide the password part when echoing a command into scrollback. */
function echoCommand(raw: string): string {
  const create = raw.match(CREATE_RE)
  if (create) {
    return `create acc ${create[1]} password ${maskSecret(create[2])} gmail ${create[3]}`
  }
  const login = raw.match(LOGIN_RE)
  if (login) {
    return `login ${login[1]} password ${maskSecret(login[2])}`
  }
  return raw.replace(/(password[ \t]+)(\S+)/gi, (_m, prefix, secret) => {
    return prefix + maskSecret(String(secret))
  })
}

const HELP_LINES: TermLine[] = [
  { text: "JARVIS terminal — suggested commands:", kind: "accent" },
  {
    text: "  create acc <username> password <your-password> gmail <you@gmail.com>",
    kind: "white",
  },
  { text: "      create a new account and start JARVIS", kind: "dim" },
  {
    text: "  login <username|gmail> password <your-password>",
    kind: "white",
  },
  { text: "      sign in to an existing account", kind: "dim" },
  { text: "  fastfetch  · show the JARVIS star reactor", kind: "white" },
  { text: "  clear      · clear the terminal screen", kind: "white" },
  { text: "  whoami     · show the current terminal user", kind: "white" },
  { text: "  help       · show this help", kind: "white" },
  {
    text:
      "Passwords: at least 8 characters, any letters, numbers, spaces or symbols — " +
      "stored only as a salted PBKDF2 hash and matched exactly (case-sensitive).",
    kind: "dim",
  },
]

/* ────────────────────────────── GATE SCREEN ────────────────────────────── */

function GateScreen({ onAuth }: { onAuth: (user?: AccountHint) => void }) {
  const [lines, setLines] = React.useState<TermLine[]>([])
  const [value, setValue] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const scrollRef = React.useRef<HTMLDivElement>(null)
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  React.useEffect(() => {
    inputRef.current?.focus()
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  React.useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
    if (!busy) inputRef.current?.focus()
  }, [lines, busy])

  const push = (...next: TermLine[]) => setLines((prev) => [...prev, ...next])

  const finishAuth = (user: AccountHint) => {
    saveAccountHint(user)
    push(
      { text: "Authentication successful.", kind: "ok" },
      { text: "Initializing JARVIS...", kind: "accent" }
    )
    timerRef.current = setTimeout(() => onAuth(user), 850)
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return

    const raw = value
    setValue("")
    if (!raw.trim()) {
      push({ text: "", kind: "cmd" })
      return
    }

    const lower = raw.trim().toLowerCase()

    if (lower === "clear" || lower === "cls") {
      setLines([])
      return
    }

    if (lower === "help" || lower === "?" || lower === "man") {
      push({ text: "help", kind: "cmd" }, ...HELP_LINES)
      return
    }

    if (lower === "fastfetch" || lower === "neofetch") {
      push(
        { text: raw.trim(), kind: "cmd" },
        {
          text: "JARVIS star reactor is displayed above — all systems nominal.",
          kind: "ok",
        }
      )
      return
    }

    if (lower === "whoami") {
      push(
        { text: "whoami", kind: "cmd" },
        { text: "guest (no active session)", kind: "white" }
      )
      return
    }

    if (lower === "ls") {
      push(
        { text: "ls", kind: "cmd" },
        {
          text: "account.cfg  fastfetch  jarvis-core  README.md",
          kind: "white",
        }
      )
      return
    }

    if (lower === "pwd") {
      push({ text: "pwd", kind: "cmd" }, { text: "/home/jarvis", kind: "white" })
      return
    }

    if (lower === "exit" || lower === "quit") {
      push(
        { text: raw.trim(), kind: "cmd" },
        {
          text: "There is no escape. Create an account or sign in.",
          kind: "err",
        }
      )
      return
    }

    if (lower === "sudo" || lower.startsWith("sudo ")) {
      push(
        { text: raw.trim(), kind: "cmd" },
        {
          text: "guest is not in the sudoers file. This incident will be reported.",
          kind: "err",
        }
      )
      return
    }

    // ── CREATE ACC … PASSWORD … GMAIL … ──────────────────────
    const create = raw.match(CREATE_RE)
    if (create) {
      const [, username, password, email] = create
      push({ text: echoCommand(raw), kind: "cmd" })

      if (!USERNAME_RE.test(username)) {
        push({
          text:
            "⚠ Username must be 3–24 characters using letters, numbers, dot, dash or underscore.",
          kind: "err",
        })
        return
      }
      if (password.length < 8) {
        push({ text: "⚠ Password must be at least 8 characters.", kind: "err" })
        return
      }
      if (password.length > 200) {
        push({ text: "⚠ Password is too long (max 200 characters).", kind: "err" })
        return
      }
      const mail = email.trim().toLowerCase()
      if (!EMAIL_RE.test(mail)) {
        push({ text: "⚠ Enter a valid Gmail address.", kind: "err" })
        return
      }

      setBusy(true)
      try {
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, email: mail, password }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          push({
            text: `⚠ ${data.error ?? "Could not create the account."}`,
            kind: "err",
          })
          setBusy(false)
          return
        }
        const user: AccountHint =
          data?.user ?? { username, email: mail }
        push({
          text: `Account created: ${user.username} <${user.email ?? mail}>`,
          kind: "success",
        })
        finishAuth(user)
      } catch {
        push({
          text: "⚠ Cannot reach the authentication server. Try again.",
          kind: "err",
        })
        setBusy(false)
      }
      return
    }

    if (/^\s*create\b/i.test(raw)) {
      push(
        { text: echoCommand(raw), kind: "cmd" },
        {
          text: "Usage: create acc <username> password <password> gmail <you@gmail.com>",
          kind: "warn",
        }
      )
      return
    }

    // ── LOGIN … PASSWORD … ───────────────────────────────────
    const login = raw.match(LOGIN_RE)
    if (login) {
      const [, identity, password] = login
      push({ text: echoCommand(raw), kind: "cmd" })
      if (!password) {
        push({
          text: "Usage: login <username|gmail> password <password>",
          kind: "warn",
        })
        return
      }

      setBusy(true)
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identity, password }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok) {
          push({
            text: `⚠ ${data.error ?? "Authentication failed."}`,
            kind: "err",
          })
          setBusy(false)
          return
        }
        const user: AccountHint = data?.user ?? { username: identity }
        finishAuth(user)
      } catch {
        push({
          text: "⚠ Cannot reach the authentication server. Try again.",
          kind: "err",
        })
        setBusy(false)
      }
      return
    }

    if (/^\s*(?:login|sign\s*in|signin)\b/i.test(raw)) {
      push(
        { text: echoCommand(raw), kind: "cmd" },
        {
          text: "Usage: login <username|gmail> password <password>",
          kind: "warn",
        }
      )
      return
    }

    // ── Unknown command ──────────────────────────────────────
    push({ text: echoCommand(raw), kind: "cmd" })
    const command = raw.trim().split(/\s+/)[0]
    push(
      { text: `jarvis-sh: command not found: ${command}`, kind: "err" },
      { text: "Type 'help' to see the suggested commands.", kind: "dim" }
    )
  }

  return (
    <TerminalFrame
      title="jarvis@setup: ~"
      footer={busy ? "working…" : "secure channel ready"}
      busy={busy}
      screenRef={scrollRef}
      onScreenClick={() => inputRef.current?.focus()}
    >
      <JarvisFastfetch status="AWAITING ACCOUNT" />

      {/* Boot / intro */}
      <div className="mb-3 space-y-0.5">
        <div className="text-[15px] font-bold tracking-wide text-[#4a9eff]">
          JARVIS OS [Version 0.5.0] — secure account gateway
        </div>
        <div className="text-slate-300">No active session on this device.</div>
        <div className="text-slate-500">
          Fresh start: create an account below to begin.
        </div>
      </div>

      {/* Suggested commands */}
      <div className="mb-4 space-y-0.5 rounded-sm border border-[#4a9eff]/25 bg-[#4a9eff]/[0.04] px-3 py-2 text-[12px] leading-5">
        <div className="text-slate-500">Suggested commands — type and press ENTER:</div>
        <div className="overflow-x-auto whitespace-pre text-[#4a9eff]">
          create acc{" "}
          <span className="text-slate-400">&lt;username&gt;</span> password{" "}
          <span className="text-slate-400">&lt;your-password&gt;</span> gmail{" "}
          <span className="text-slate-400">&lt;you@gmail.com&gt;</span>
        </div>
        <div className="overflow-x-auto whitespace-pre text-[#4a9eff]">
          login{" "}
          <span className="text-slate-400">&lt;username|gmail&gt;</span> password{" "}
          <span className="text-slate-400">&lt;your-password&gt;</span>
        </div>
        <div className="text-slate-600">
          help · fastfetch · clear · whoami
        </div>
      </div>

      {/* Command history / output */}
      <div className="space-y-0.5">
        {lines.map((l, i) => (
          <div
            key={i}
            className={`whitespace-pre-wrap break-words ${
              l.kind ? CLASSES[l.kind] : "text-white"
            }`}
          >
            {l.kind === "cmd" && <Prompt user="jarvis" host="setup" />}
            {l.text}
          </div>
        ))}
      </div>

      {/* Live prompt */}
      <form onSubmit={submit} className="mt-1 flex items-center gap-0">
        <Prompt user="jarvis" host="setup" />
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={busy}
          autoFocus
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          aria-label="JARVIS terminal command"
          placeholder={busy ? "working…" : ""}
          className="min-w-0 flex-1 border-none bg-transparent font-mono text-[13px] text-white caret-orange-400 outline-none placeholder:text-slate-600 disabled:opacity-50 sm:text-[13.5px]"
        />
      </form>

      <div className="mt-4 text-[11px] leading-5 text-slate-600">
        Passwords may contain letters, numbers, spaces and any symbols — the
        exact password is required every time. Stored only as a salted hash
        (PBKDF2), never in plain text.
      </div>
    </TerminalFrame>
  )
}

/* ────────────────────────────── LOCK SCREEN ────────────────────────────── */

function LockScreen({
  username,
  onAuth,
  onSwitchAccount,
}: {
  username: string
  onAuth: (user?: AccountHint) => void
  onSwitchAccount: () => void
}) {
  const [value, setValue] = React.useState("")
  const [lines, setLines] = React.useState<TermLine[]>([])
  const [busy, setBusy] = React.useState(false)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const scrollRef = React.useRef<HTMLDivElement>(null)
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  React.useEffect(() => {
    inputRef.current?.focus()
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  React.useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
    if (!busy) inputRef.current?.focus()
  }, [lines, busy])

  const push = (...next: TermLine[]) => setLines((prev) => [...prev, ...next])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    // Exact value — never trim or transform the password.
    const pwd = value
    setValue("")
    if (!pwd) return

    push({
      text: `Enter your Jarvis password: ${"•".repeat(Math.min(pwd.length, 20))}`,
      kind: "cmd",
    })
    setBusy(true)

    try {
      const res = await fetch("/api/auth/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: pwd, username }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        error?: unknown
        attemptsLeft?: unknown
        code?: unknown
        user?: { username?: string; email?: string }
      }

      if (res.ok) {
        const user: AccountHint = {
          username: data.user?.username ?? username,
          email: data.user?.email,
        }
        saveAccountHint(user)
        push(
          { text: "Authentication successful.", kind: "ok" },
          { text: "Initializing JARVIS...", kind: "accent" }
        )
        timerRef.current = setTimeout(() => onAuth(user), 800)
        return
      }

      if (data.code === "no_account") {
        push({
          text: `No account found for "${username}". Returning to account setup...`,
          kind: "err",
        })
        timerRef.current = setTimeout(onSwitchAccount, 1400)
        return
      }

      const message =
        typeof data.error === "string"
          ? data.error
          : "Access denied. Incorrect password."
      const left =
        typeof data.attemptsLeft === "number" ? data.attemptsLeft : null
      push(
        { text: message, kind: "err" },
        ...(left !== null && left > 0
          ? [
              {
                text: `${left} attempt${left === 1 ? "" : "s"} left before a temporary lock.`,
                kind: "dim" as const,
              },
            ]
          : [])
      )
      setBusy(false)
    } catch {
      push({
        text: "Cannot reach the authentication server. Try again.",
        kind: "err",
      })
      setBusy(false)
    }
  }

  return (
    <TerminalFrame
      title={`${username}@jarvis: ~`}
      footer={busy ? "verifying…" : "terminal ready — locked"}
      busy={busy}
      screenRef={scrollRef}
      onScreenClick={() => inputRef.current?.focus()}
    >
      <JarvisFastfetch status="LOCKED · SECURE" />

      {/* Welcome */}
      <div className="mb-3 space-y-0.5">
        <div className="text-[17px] font-bold tracking-wide text-[#4a9eff]">
          Welcome back to JARVIS
        </div>
        <div className="text-slate-300">
          Secure terminal established. Identity:{" "}
          <span className="text-white">{username}</span>
        </div>
        <div className="text-slate-500">
          Enter your exact JARVIS password to unlock this device.
        </div>
      </div>

      {/* Previous attempts / messages */}
      <div className="space-y-0.5">
        {lines.map((l, i) => (
          <div
            key={i}
            className={`whitespace-pre-wrap break-words ${
              l.kind ? CLASSES[l.kind] : "text-white"
            }`}
          >
            {l.kind === "cmd" && <Prompt user={username} host="jarvis" />}
            {l.text}
          </div>
        ))}
      </div>

      {/* Live password prompt */}
      <form onSubmit={submit} className="mt-1 flex flex-wrap items-center gap-x-0">
        <Prompt user={username} host="jarvis" />
        <span className="shrink-0 text-slate-300">
          Enter your Jarvis password:
        </span>
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          type="password"
          autoFocus
          disabled={busy}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Jarvis password"
          className="min-w-[100px] flex-1 border-none bg-transparent px-1 font-mono text-[13px] tracking-widest text-white caret-orange-400 outline-none disabled:opacity-40 sm:text-[13.5px]"
        />
      </form>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <span>Press ENTER to unlock · exact password, case-sensitive</span>
        <button
          type="button"
          onClick={onSwitchAccount}
          className="font-mono text-slate-500 underline-offset-2 transition hover:text-red-400 hover:underline"
        >
          switch account
        </button>
      </div>
    </TerminalFrame>
  )
}

/* ──────────────────────────────── COMPONENT ──────────────────────────────── */

export default function LoginTerminal({
  mode,
  username,
  onAuth,
  onSwitchAccount,
}: {
  mode: Mode
  /** Known account name for the lock prompt (session cookie or device hint). */
  username?: string
  onAuth: (user?: AccountHint) => void
  onSwitchAccount?: () => void
}) {
  if (mode === "lock" && username) {
    return (
      <LockScreen
        username={username}
        onAuth={onAuth}
        onSwitchAccount={
          onSwitchAccount ??
          (() => {
            window.location.reload()
          })
        }
      />
    )
  }
  return <GateScreen onAuth={onAuth} />
}
