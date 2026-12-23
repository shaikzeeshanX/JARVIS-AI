"use client"

import * as React from "react"
import AccountAvatar from "@/components/AccountAvatar"
import { loadKnownAccounts } from "@/lib/account"

/**
 * Top-bar signed-in account chip + compact session popover.
 * Clicking the chip opens a small session panel right there (not the sidebar),
 * with account identity, JARVIS AI status, add/switch account and sign out.
 */
export default function AccountPopover({
  username,
  email,
  onAddAccount,
  onSwitchAccount,
  onSignOut,
}: {
  username?: string | null
  email?: string | null
  onAddAccount: () => void
  onSwitchAccount: () => void
  onSignOut: () => void
}) {
  const [open, setOpen] = React.useState(false)
  const [deviceAccounts, setDeviceAccounts] = React.useState(1)
  const rootRef = React.useRef<HTMLDivElement | null>(null)

  React.useEffect(() => {
    if (!open) return
    setDeviceAccounts(Math.max(1, loadKnownAccounts().length))
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Open account session"
        title={
          email
            ? `Signed in as ${username ?? "your account"} · ${email}`
            : "Open signed-in account session"
        }
        className={`flex items-center gap-2 rounded-full border bg-void/50 py-1 pl-2.5 pr-1 text-left transition ${
          open
            ? "border-arc/60 bg-edge/40"
            : "border-edge hover:border-arc/40 hover:bg-edge/40"
        }`}
      >
        <span className="hidden min-w-0 text-right sm:block">
          <span className="block max-w-[150px] truncate text-[11px] font-medium leading-4 text-ink-200">
            {username || "Signed in"}
          </span>
          <span className="block max-w-[150px] truncate text-[9px] leading-3 text-ink-500">
            {email || "Account"}
          </span>
        </span>
        <AccountAvatar
          username={username || "User"}
          email={email}
          size={28}
          showStatus
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Account session"
          className="absolute right-0 top-[calc(100%+8px)] z-[75] w-[min(20rem,calc(100vw-1rem))] overflow-hidden rounded-2xl border border-edge bg-panel/95 shadow-2xl backdrop-blur animate-fade-up"
        >
          {/* Compact signed-in session */}
          <div className="p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase tracking-widest text-ink-500">
                Account session
              </span>
              <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[9px] font-medium text-emerald-300">
                Signed in
              </span>
            </div>

            <div className="mt-2.5 flex items-center gap-3 rounded-xl border border-edge bg-void/55 p-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink-100">
                  {username || "Signed in"}
                </p>
                <p
                  className="mt-0.5 truncate text-[11px] text-ink-500"
                  title={email ?? undefined}
                >
                  {email || "Gmail not linked"}
                </p>
                <div className="mt-1.5 inline-flex max-w-full items-center gap-1.5 rounded-md border border-arc/25 bg-arc/10 px-1.5 py-1">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                  <span className="truncate text-[10px] text-ink-400">
                    <span className="font-semibold text-arc-bright">JARVIS AI</span>{" "}
                    · Ready to help
                  </span>
                </div>
              </div>
              <AccountAvatar
                username={username || "User"}
                email={email}
                size={46}
                showStatus
              />
            </div>

            <p className="mt-2 text-[10px] text-ink-600">
              {deviceAccounts} account{deviceAccounts === 1 ? "" : "s"} saved on this
              device
            </p>
          </div>

          <div className="border-t border-edge p-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onAddAccount()
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-ink-300 transition hover:bg-edge/40 hover:text-ink-100"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-arc/25 bg-arc/10 text-arc-bright">
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
              <span className="min-w-0">
                <span className="block font-medium">Add account</span>
                <span className="mt-0.5 block text-[10px] text-ink-600">
                  Create or sign in to another account in the terminal
                </span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onSwitchAccount()
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-ink-300 transition hover:bg-edge/40 hover:text-ink-100"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-arc/25 bg-arc/10 text-arc-bright">
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4"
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
              </span>
              <span className="min-w-0">
                <span className="block font-medium">Switch account</span>
                <span className="mt-0.5 block text-[10px] text-ink-600">
                  Choose another saved account in the terminal
                </span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                onSignOut()
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-xs text-ink-400 transition hover:bg-red-500/10 hover:text-red-300"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-red-500/25 bg-red-500/10 text-red-300">
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M12 3v8" />
                  <path d="M17.5 6.5a7 7 0 1 1-11 0" />
                </svg>
              </span>
              <span className="min-w-0">
                <span className="block font-medium">Sign out</span>
                <span className="mt-0.5 block text-[10px] text-ink-600">
                  Lock JARVIS and clear local chats
                </span>
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
