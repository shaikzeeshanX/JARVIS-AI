"use client"

import * as React from "react"
import {
  loadKnownAccounts,
  saveAccountHint,
  type AccountHint,
} from "@/lib/account"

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

type Mode = "gate" | "lock" | "reset"

type LineKind =
  | "cmd"
  | "ok"
  | "err"
  | "dim"
  | "accent"
  | "white"
  | "warn"
  | "success"
  | "fastfetch"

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
  fastfetch: "text-white",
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
    <div className="mb-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8">
      {/* Star reactor */}
      <div
        className="shrink-0 select-none overflow-hidden font-mono text-[9.5px] leading-[1.02] tracking-[-0.02em] drop-shadow-[0_0_8px_rgba(74,158,255,0.35)] sm:text-[12.5px]"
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
      <div className="min-w-0 flex-1 select-none font-mono text-[12px] leading-[19px] sm:text-[13.5px] sm:leading-[21px]">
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
            <span key={i} className={`h-3 w-5 ${c}`} />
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
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-black">
      {/* Full-width terminal title bar */}
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-[#4a9eff]/40 bg-[#0a0604] px-4 select-none sm:px-6">
        <div className="flex items-center gap-2.5">
          <span
            className={`h-3 w-3 rounded-full bg-orange-500 ${
              busy ? "animate-pulse-soft" : ""
            }`}
          />
          <span className="font-mono text-[11.5px] text-white">{title}</span>
        </div>
      </div>

      {/* Full-screen terminal canvas — left aligned, full width */}
      <div
        ref={screenRef}
        onClick={onScreenClick}
        className="flex-1 overflow-y-auto px-5 py-5 font-mono text-[13px] leading-6 sm:px-6 sm:py-6 sm:text-[13.5px] [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
      >
        <div className="w-full">{children}</div>
      </div>

      {/* Full-width status bar */}
      <div className="flex h-7 shrink-0 items-center justify-between border-t border-[#4a9eff]/40 bg-[#0a0604] px-4 font-mono text-[10px] text-slate-500 sm:px-6">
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

const ACCOUNT_HELP_LINES: TermLine[] = [
  { text: "JARVIS account terminal — available commands:", kind: "accent" },
  { text: "  /switch ~acc/   · list other accounts saved on this device", kind: "white" },
  { text: "  /select ~1/     · pick an account by its number", kind: "white" },
  { text: "  /password <password>/ · verify the selected account's password", kind: "white" },
  { text: "  /back/          · return to JARVIS without switching", kind: "white" },
  { text: "  /open ~research/ · enter research session (deeper answers)", kind: "white" },
  {
    text: "  create acc <username> password <password> gmail <gmail>",
    kind: "white",
  },
  { text: "      add a new account and sign in to it", kind: "dim" },
  { text: "  login <username|gmail> password <password>", kind: "white" },
  { text: "      add/sign in to an existing account", kind: "dim" },
  { text: "  help · fastfetch · clear · whoami", kind: "dim" },
]

function accountLabel(a: { username: string; email?: string | null }): string {
  return `${a.username} <${a.email ?? "no Gmail"}>`
}

function stripCommandWrappers(raw: string): string {
  return raw
    .trim()
    .replace(/^\/+/, "")
    .replace(/\/+$/, "")
    .trim()
}

function plainCommand(raw: string): string {
  return stripCommandWrappers(raw)
    .toLowerCase()
    .replace(/~/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

/** Candidate password strings for the `/password <password>/` command. */
function passwordCandidates(body: string): string[] {
  const list: string[] = []
  const add = (v: string) => {
    if (v.length > 0 && !list.includes(v)) list.push(v)
  }
  // Trailing slash is the command terminator; also try the exact body so a
  // password that truly ends with "/" still works.
  if (body.endsWith("/")) add(body.slice(0, -1))
  add(body)
  if (body.startsWith("~")) {
    const noTilde = body.slice(1)
    if (noTilde.endsWith("/")) add(noTilde.slice(0, -1))
    add(noTilde)
  }
  return list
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
  { text: "  reset password <your-gmail>  ·  forgot password <your-gmail>", kind: "white" },
  { text: "      email a secure reset link (expires in 30 minutes)", kind: "dim" },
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

function GateScreen({
  onAuth,
  currentUser,
  startHint,
  onBack,
  onOpenResearch,
  onCloseResearch,
}: {
  onAuth: (user?: AccountHint) => void
  currentUser?: { username: string; email?: string | null }
  startHint?: "terminal" | "add" | "switch"
  onBack?: () => void
  onOpenResearch?: () => void
  onCloseResearch?: () => void
}) {
  const [lines, setLines] = React.useState<TermLine[]>([])
  const [value, setValue] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const [listedAccounts, setListedAccounts] = React.useState<AccountHint[]>([])
  const [pendingAccount, setPendingAccount] = React.useState<AccountHint | null>(
    null
  )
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
    const plain = plainCommand(raw)

    if (lower === "clear" || lower === "cls") {
      setLines([])
      return
    }

    if (lower === "help" || lower === "?" || lower === "man") {
      push(
        { text: "help", kind: "cmd" },
        ...(currentUser ? ACCOUNT_HELP_LINES : HELP_LINES)
      )
      return
    }

    if (lower === "fastfetch" || lower === "neofetch") {
      // Hidden by default — the star reactor appears only on request.
      push(
        { text: raw.trim(), kind: "cmd" },
        { text: "", kind: "fastfetch" }
      )
      return
    }

    if (lower === "whoami") {
      push(
        { text: "whoami", kind: "cmd" },
        {
          text: currentUser
            ? `${accountLabel(currentUser)} (signed in)`
            : "guest (no active session)",
          kind: "white",
        }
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
          text: currentUser
            ? "Type /back/ to return to JARVIS."
            : "There is no escape. Create an account or sign in.",
          kind: currentUser ? "warn" : "err",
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

    // ── FORGOT / RESET PASSWORD <gmail> — email a secure reset link ──
    // The server always answers generically (never reveals whether an
    // account exists), so this echo is the same either way.
    // Bare "reset" / "forgot password" (no email) shows usage instead of
    // falling through to "command not found".
    if (/^\s*(?:forgot|reset)(?:[-\s]+password)?\s*$/i.test(raw)) {
      push(
        { text: raw.trim(), kind: "cmd" },
        {
          text: "Usage: reset password <your-gmail>  (or: forgot password <your-gmail>)",
          kind: "warn",
        },
        {
          text: "Emails a secure reset link — expires in 30 minutes, works once.",
          kind: "dim",
        }
      )
      return
    }
    const forgot = raw.match(
      /^\s*(?:forgot(?:\s+password)?|reset(?:[-\s]+password)?)\s+(\S+)\s*$/i
    )
    if (forgot) {
      const resetEmail = forgot[1]
      push({ text: raw.trim(), kind: "cmd" })
      setBusy(true)
      try {
        await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: resetEmail }),
        })
      } catch {
        /* generic message below either way */
      }
      push(
        {
          text: "If an account exists for that email, a reset link is on its way.",
          kind: "ok",
        },
        {
          text: "It expires in 30 minutes and works once — also check spam.",
          kind: "dim",
        }
      )
      setBusy(false)
      return
    }

    // ── /OPEN ~RESEARCH — enter the research session (signed-in only) ──
    if (/^\/?open\s+~research$/i.test(raw.trim())) {
      push({ text: raw.trim(), kind: "cmd" })
      if (currentUser && onOpenResearch) {
        push({ text: "Opening research session...", kind: "ok" })
        timerRef.current = setTimeout(onOpenResearch, 400)
      } else {
        push({
          text: "Sign in first — then type /open ~research inside JARVIS.",
          kind: "warn",
        })
      }
      return
    }

    if (/^\/?close\s+~research$/i.test(raw.trim())) {
      push({ text: raw.trim(), kind: "cmd" })
      if (currentUser && onCloseResearch) {
        push({ text: "Closing research session...", kind: "ok" })
        timerRef.current = setTimeout(onCloseResearch, 400)
      } else {
        push({ text: "Research mode is not active.", kind: "warn" })
      }
      return
    }

    // ── ACCOUNT TERMINAL (inside a signed-in session) ────────
    // /back/ — return to JARVIS without changing the session
    if (currentUser && (plain === "back" || plain === "cancel")) {
      push(
        { text: raw.trim(), kind: "cmd" },
        { text: `Returning to JARVIS as ${currentUser.username}...`, kind: "accent" }
      )
      if (onBack) timerRef.current = setTimeout(onBack, 350)
      return
    }

    // /switch ~acc/ — list other known accounts (username + Gmail only)
    if (
      plain === "switch" ||
      plain === "switch acc" ||
      plain === "switch account" ||
      plain === "switch accounts"
    ) {
      push({ text: raw.trim(), kind: "cmd" })
      if (!currentUser) {
        push({
          text: "No active session to switch from. Use login <username|gmail> password <password>.",
          kind: "warn",
        })
        return
      }
      const others = loadKnownAccounts().filter(
        (a) =>
          a.username.toLowerCase() !== currentUser.username.toLowerCase() &&
          (!currentUser.email ||
            (a.email ?? "").toLowerCase() !== currentUser.email.toLowerCase())
      )
      setListedAccounts(others)
      setPendingAccount(null)
      if (others.length === 0) {
        push(
          { text: "No other accounts found on this device yet.", kind: "warn" },
          {
            text: "Add one with: create acc <username> password <password> gmail <email>",
            kind: "dim",
          },
          { text: "Type /back/ to return to JARVIS.", kind: "dim" }
        )
        return
      }
      push(
        { text: "Other existing accounts on this device:", kind: "accent" },
        ...others.map(
          (a, i): TermLine => ({
            text: `  ${i + 1}. ${a.username}  <${a.email ?? "no Gmail"}>`,
            kind: "white",
          })
        ),
        {
          text: "Type /select ~1/ with the account number shown above.",
          kind: "dim",
        }
      )
      return
    }

    // /select ~1/ — choose an account by number
    const selectMatch = currentUser
      ? stripCommandWrappers(raw).match(/^select[ \t]+~?(\d+)$/i)
      : null
    if (selectMatch) {
      push({ text: raw.trim(), kind: "cmd" })
      const n = Number(selectMatch[1])
      if (listedAccounts.length === 0) {
        push({
          text: "No account list yet. Type /switch ~acc/ first.",
          kind: "warn",
        })
        return
      }
      if (!Number.isInteger(n) || n < 1 || n > listedAccounts.length) {
        push({
          text: `Invalid account number. Choose 1–${listedAccounts.length} from the list above.`,
          kind: "err",
        })
        return
      }
      const chosen = listedAccounts[n - 1]
      setPendingAccount(chosen)
      push(
        { text: `Selected account ${n}: ${accountLabel(chosen)}`, kind: "success" },
        {
          text: "Now enter its exact password with: /password <password>/",
          kind: "accent",
        },
        {
          text: "Type /back/ if you do not want to switch and want to return to JARVIS.",
          kind: "dim",
        }
      )
      return
    }

    // /password <password>/ — verify the selected account
    if (currentUser && /^\s*\/?password(?:[ \t]|$)/i.test(raw)) {
      const pwMatch = raw.match(/^\s*\/?password[ \t]([\s\S]*)$/i)
      const body = pwMatch ? pwMatch[1] : ""
      const candidates = passwordCandidates(body)
      push(
        {
          text: `/password ${maskSecret(candidates[0] ?? " ")}`,
          kind: "cmd",
        }
      )
      if (!pendingAccount) {
        push({
          text: "No account selected. Type /switch ~acc/ then /select ~1/ first.",
          kind: "warn",
        })
        return
      }
      if (!candidates.length) {
        push({
          text: "Usage: /password <password>/  (choose an account with /select ~1/ first)",
          kind: "warn",
        })
        return
      }

      setBusy(true)
      try {
        const res = await fetch("/api/auth/switch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: pendingAccount.username,
            password: candidates[0],
            passwords: candidates,
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (res.ok) {
          const user: AccountHint = {
            username: data?.user?.username ?? pendingAccount.username,
            email: data?.user?.email ?? pendingAccount.email ?? undefined,
          }
          saveAccountHint(user)
          push(
            {
              text: `Authentication successful. Switching to ${accountLabel(user)}...`,
              kind: "success",
            },
            { text: "Loading your JARVIS workspace...", kind: "accent" }
          )
          timerRef.current = setTimeout(() => onAuth(user), 850)
          return
        }
        const message =
          typeof data.error === "string"
            ? data.error
            : "Access denied. Incorrect password."
        push({ text: message, kind: "err" })
        if (typeof data.attemptsLeft === "number" && data.attemptsLeft > 0) {
          push({
            text: `${data.attemptsLeft} attempt${
              data.attemptsLeft === 1 ? "" : "s"
            } left before a temporary lock.`,
            kind: "dim",
          })
        }
        setBusy(false)
      } catch {
        push({
          text: "Cannot reach the authentication server. Try again.",
          kind: "err",
        })
        setBusy(false)
      }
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

  const promptUser = currentUser ? currentUser.username : "jarvis"
  const promptHost = currentUser ? "jarvis" : "setup"

  return (
    <TerminalFrame
      title={
        currentUser
          ? `${currentUser.username}@jarvis: ~/accounts`
          : "jarvis@setup: ~"
      }
      footer={
        busy
          ? "working…"
          : currentUser
            ? "account terminal — session active"
            : "secure channel ready"
      }
      busy={busy}
      screenRef={scrollRef}
      onScreenClick={() => inputRef.current?.focus()}
    >
      {/* fastfetch hidden by default — type fastfetch to show it */}

      {/* Boot / intro */}
      {currentUser ? (
        <div className="mb-3 space-y-0.5">
          <div className="text-[15px] font-bold tracking-wide text-[#4a9eff]">
            JARVIS OS [Version 0.5.0] — account terminal
          </div>
          <div className="text-slate-300">
            Signed in as <span className="text-white">{currentUser.username}</span>{" "}
            &lt;{currentUser.email ?? "no Gmail"}&gt;.
          </div>
          <div className="text-slate-500">
            {startHint === "switch"
              ? "Type /switch ~acc/ to list other accounts, choose one with /select ~1/, then verify with /password <password>/."
              : startHint === "add"
                ? "Add another account below with create acc ... or login ... ."
                : "Switch accounts with /switch ~acc/ or add another account with create acc ... ."}
          </div>
        </div>
      ) : (
        <div className="mb-3 space-y-0.5">
          <div className="text-[15px] font-bold tracking-wide text-[#4a9eff]">
            JARVIS OS [Version 0.5.0] — secure account gateway
          </div>
          <div className="text-slate-300">No active session on this device.</div>
          <div className="text-slate-500">
            Fresh start: create an account below to begin.
          </div>
        </div>
      )}

      {/* Suggested commands */}
      <div className="mb-4 space-y-0.5 rounded-sm border border-[#4a9eff]/25 bg-[#4a9eff]/[0.04] px-3 py-2 text-[12px] leading-5">
        <div className="text-slate-500">Suggested commands — type and press ENTER:</div>
        {currentUser ? (
          <>
            <div className="overflow-x-auto whitespace-pre text-[#4a9eff]">
              /switch ~acc/{" "}
              <span className="text-slate-500">· list other accounts on this device</span>
            </div>
            <div className="overflow-x-auto whitespace-pre text-[#4a9eff]">
              /select ~1/{" "}
              <span className="text-slate-500">· choose an account number</span>
            </div>
            <div className="overflow-x-auto whitespace-pre text-[#4a9eff]">
              /password &lt;password&gt;/{" "}
              <span className="text-slate-500">· verify the selected account</span>
            </div>
            <div className="overflow-x-auto whitespace-pre text-[#4a9eff]">
              /back/{" "}
              <span className="text-slate-500">· return to JARVIS without switching</span>
            </div>
            <div className="overflow-x-auto whitespace-pre text-[#4a9eff]">
              create acc{" "}
              <span className="text-slate-400">&lt;username&gt;</span> password{" "}
              <span className="text-slate-400">&lt;password&gt;</span> gmail{" "}
              <span className="text-slate-400">&lt;you@gmail.com&gt;</span>
            </div>
            <div className="overflow-x-auto whitespace-pre text-[#4a9eff]">
              login{" "}
              <span className="text-slate-400">&lt;username|gmail&gt;</span> password{" "}
              <span className="text-slate-400">&lt;password&gt;</span>
            </div>
            <div className="text-slate-600">
              help · fastfetch · clear · whoami
            </div>
          </>
        ) : (
          <>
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
            <div className="overflow-x-auto whitespace-pre text-[#4a9eff]">
              reset / forgot password{" "}
              <span className="text-slate-400">&lt;you@gmail.com&gt;</span>
              <span className="text-slate-500">{" "}· email a reset link</span>
            </div>
            <div className="text-slate-600">
              help · fastfetch · clear · whoami
            </div>
          </>
        )}
      </div>

      {/* Command history / output */}
      <div className="space-y-0.5">
        {lines.map((l, i) =>
          l.kind === "fastfetch" ? (
            <JarvisFastfetch
              key={i}
              status={
                currentUser
                  ? startHint === "switch"
                    ? "SWITCH ACCOUNT · SECURE"
                    : "ACCOUNT LINKED · SECURE"
                  : "AWAITING ACCOUNT"
              }
            />
          ) : (
            <div
              key={i}
              className={`whitespace-pre-wrap break-words ${
                l.kind ? CLASSES[l.kind] : "text-white"
              }`}
            >
              {l.kind === "cmd" && <Prompt user={promptUser} host={promptHost} />}
              {l.text}
            </div>
          )
        )}
      </div>

      {/* Live prompt */}
      <form onSubmit={submit} className="mt-1 flex items-center gap-0">
        <Prompt user={promptUser} host={promptHost} />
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
          placeholder={
            busy
              ? "working…"
              : currentUser
                ? "type a command like /switch ~acc/"
                : ""
          }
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
  onForgotPassword,
}: {
  username: string
  onAuth: (user?: AccountHint) => void
  onSwitchAccount: () => void
  onForgotPassword?: () => void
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

    // Easter egg: show fastfetch instead of counting it as a password try.
    const probe = pwd.trim().toLowerCase()
    if (probe === "fastfetch" || probe === "neofetch") {
      push(
        { text: "fastfetch", kind: "cmd" },
        { text: "", kind: "fastfetch" }
      )
      return
    }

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
      {/* fastfetch hidden by default — type fastfetch to show it */}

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
        {lines.map((l, i) =>
          l.kind === "fastfetch" ? (
            <JarvisFastfetch key={i} status="LOCKED · SECURE" />
          ) : (
            <div
              key={i}
              className={`whitespace-pre-wrap break-words ${
                l.kind ? CLASSES[l.kind] : "text-white"
              }`}
            >
              {l.kind === "cmd" && <Prompt user={username} host="jarvis" />}
              {l.text}
            </div>
          )
        )}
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
        <span className="flex items-center gap-3">
          <button
            type="button"
            onClick={onForgotPassword ?? onSwitchAccount}
            className="font-mono text-slate-500 underline-offset-2 transition hover:text-[#4a9eff] hover:underline"
          >
            forgot password?
          </button>
          <button
            type="button"
            onClick={onSwitchAccount}
            className="font-mono text-slate-500 underline-offset-2 transition hover:text-red-400 hover:underline"
          >
            switch account
          </button>
        </span>
      </div>
    </TerminalFrame>
  )
}

/* ──────────────────────────── RESET SCREEN ────────────────────────────── */

function ResetScreen({
  token,
  onDone,
}: {
  token?: string
  onDone: () => void
}) {
  const [value, setValue] = React.useState("")
  const [lines, setLines] = React.useState<TermLine[]>([])
  const [busy, setBusy] = React.useState(false)
  const [stage, setStage] = React.useState<"new" | "confirm">("new")
  const firstRef = React.useRef("")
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
  const mask = (s: string) => "•".repeat(Math.min(s.length, 20))

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    // Exact value — never trim or transform the password.
    const pwd = value
    setValue("")
    if (!pwd) return

    // Easter egg: show fastfetch instead of treating it as a password.
    const probe = pwd.trim().toLowerCase()
    if (probe === "fastfetch" || probe === "neofetch") {
      push(
        { text: "fastfetch", kind: "cmd" },
        { text: "", kind: "fastfetch" }
      )
      return
    }

    if (!token) {
      push({
        text: "This reset link is invalid or missing. Go back and request a new one.",
        kind: "err",
      })
      return
    }

    if (stage === "new") {
      firstRef.current = pwd
      setStage("confirm")
      push(
        { text: `New password: ${mask(pwd)}`, kind: "cmd" },
        { text: "Enter the same password again:", kind: "dim" }
      )
      return
    }

    push({ text: `Confirm password: ${mask(pwd)}`, kind: "cmd" })
    if (pwd !== firstRef.current) {
      firstRef.current = ""
      setStage("new")
      push({ text: "Passwords do not match. Please try again.", kind: "err" })
      return
    }

    setBusy(true)
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password: pwd }),
      })
      const data = (await res.json().catch(() => ({}))) as { error?: unknown }
      if (res.ok) {
        push(
          { text: "Password reset successful.", kind: "ok" },
          {
            text: "Returning to sign-in — unlock with your new password.",
            kind: "accent",
          }
        )
        timerRef.current = setTimeout(onDone, 1400)
        return
      }
      push({
        text:
          typeof data.error === "string"
            ? data.error
            : "This reset link is invalid or has expired. Request a new one at the gate.",
        kind: "err",
      })
      firstRef.current = ""
      setStage("new")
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
      title="jarvis@reset: ~"
      footer={busy ? "verifying…" : "password reset — secure"}
      busy={busy}
      screenRef={scrollRef}
      onScreenClick={() => inputRef.current?.focus()}
    >
      {/* fastfetch hidden by default — type fastfetch to show it */}

      <div className="mb-3 space-y-0.5">
        <div className="text-[17px] font-bold tracking-wide text-[#4a9eff]">
          Reset your JARVIS password
        </div>
        <div className="text-slate-300">
          {token
            ? "Choose a new exact password (at least 8 characters — any letters, numbers, spaces or symbols)."
            : "This reset link is invalid or missing. Go back to the account gate and type: forgot password <your-gmail>"}
        </div>
        <div className="text-slate-500">
          {token
            ? "This link works once and expires in 30 minutes. You will sign in with the new password afterwards."
            : ""}
        </div>
      </div>

      <div className="space-y-0.5">
        {lines.map((l, i) =>
          l.kind === "fastfetch" ? (
            <JarvisFastfetch key={i} status="PASSWORD RESET · SECURE" />
          ) : (
            <div
              key={i}
              className={`whitespace-pre-wrap break-words ${
                l.kind ? CLASSES[l.kind] : "text-white"
              }`}
            >
              {l.kind === "cmd" && <Prompt user="jarvis" host="reset" />}
              {l.text}
            </div>
          )
        )}
      </div>

      {token && (
        <form onSubmit={submit} className="mt-1 flex flex-wrap items-center gap-x-0">
          <Prompt user="jarvis" host="reset" />
          <span className="shrink-0 text-slate-300">
            {stage === "new" ? "New password:" : "Confirm password:"}
          </span>
          <input
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            type="password"
            autoFocus
            disabled={busy}
            autoComplete="new-password"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label={stage === "new" ? "New password" : "Confirm new password"}
            className="min-w-[100px] flex-1 border-none bg-transparent px-1 font-mono text-[13px] tracking-widest text-white caret-orange-400 outline-none disabled:opacity-40 sm:text-[13.5px]"
          />
        </form>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
        <span>Exact password, case-sensitive · link works once, expires in 30 minutes</span>
        <button
          type="button"
          onClick={onDone}
          className="font-mono text-slate-500 underline-offset-2 transition hover:text-[#4a9eff] hover:underline"
        >
          back to sign-in
        </button>
      </div>
    </TerminalFrame>
  )
}

/* ──────────────────────────────── COMPONENT ──────────────────────────────── */

export default function LoginTerminal({
  mode,
  username,
  email,
  onAuth,
  onSwitchAccount,
  onBack,
  startHint,
  token,
  onResetDone,
  onForgotPassword,
  onOpenResearch,
  onCloseResearch,
}: {
  mode: Mode
  /** Known account name for the lock prompt (session cookie or device hint). */
  username?: string
  email?: string | null
  onAuth: (user?: AccountHint) => void
  onSwitchAccount?: () => void
  /** Account-terminal context: /back/ returns to the signed-in app. */
  onBack?: () => void
  startHint?: "terminal" | "add" | "switch"
  /** Password-reset token from the email link (mode="reset"). */
  token?: string
  onResetDone?: () => void
  /** Lock screen "forgot password?" → gate without wiping local data. */
  onForgotPassword?: () => void
  /** Account terminal "/open ~research" → enter research session in the app. */
  onOpenResearch?: () => void
  /** Account terminal "/close ~research" → exit research session in the app. */
  onCloseResearch?: () => void
}) {
  if (mode === "reset") {
    return (
      <ResetScreen
        token={token}
        onDone={onResetDone ?? (() => onAuth())}
      />
    )
  }
  if (mode === "lock" && username) {
    return (
      <LockScreen
        username={username}
        onAuth={onAuth}
        onForgotPassword={onForgotPassword}
        onSwitchAccount={
          onSwitchAccount ??
          (() => {
            window.location.reload()
          })
        }
      />
    )
  }
  return (
    <GateScreen
      onAuth={onAuth}
      currentUser={
        username ? { username, email: email ?? null } : undefined
      }
      startHint={startHint}
      onBack={onBack}
      onOpenResearch={onOpenResearch}
      onCloseResearch={onCloseResearch}
    />
  )
}
