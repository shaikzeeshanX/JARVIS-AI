"use client"

import * as React from "react"
import type { Conversation } from "@/lib/types"
import { THEMES, applyTheme, type ThemeId } from "@/lib/theme"
import AccountAvatar from "@/components/AccountAvatar"

function timeAgo(ts: number): string {
  const s = Math.floor((Date.now() - ts) / 1000)
  if (s < 60) return "just now"
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

function PinIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 17v5" />
      <path d="M9 3h6l-1 6 3 2v2H7v-2l3-2-1-6z" />
    </svg>
  )
}

export default function Sidebar({
  conversations,
  activeId,
  onNew,
  onSelect,
  onDelete,
  onTogglePin,
  onOpenSettings,
  onOpenAbout,
  onOpenHelp,
  onOpenKnowledgeBase,
  onOpenTerminal,
  onExportChat,
  canExport = false,
  onSignOut,
  collapsed,
  theme,
  onThemeChange,
  username,
  email,
}: {
  conversations: Conversation[]
  activeId: string | null
  onNew: () => void
  onSelect: (id: string) => void
  onDelete: (id: string) => void
  onTogglePin: (id: string) => void
  onOpenSettings: () => void
  onOpenAbout: () => void
  onOpenHelp?: () => void
  onOpenKnowledgeBase?: () => void
  onOpenTerminal?: () => void
  onExportChat?: () => void
  canExport?: boolean
  onSignOut: () => void
  collapsed: boolean
  theme: ThemeId
  onThemeChange: (theme: ThemeId) => void
  username?: string | null
  email?: string | null
}) {
  const [query, setQuery] = React.useState("")
  const [showAllHistory, setShowAllHistory] = React.useState(false)
  const [themeOpen, setThemeOpen] = React.useState(false)
  // Hover/focus preview only — applied visually, committed on click-select.
  const [previewTheme, setPreviewTheme] = React.useState<ThemeId | null>(null)
  const themeRef = React.useRef<HTMLDivElement | null>(null)

  const activeTheme =
    THEMES.find((t) => t.id === (previewTheme ?? theme)) ?? THEMES[0]

  // Closing the picker without selecting reverts any preview to the
  // committed theme, so the applied theme stays stable until a click
  // explicitly selects (commits) a new one.
  React.useEffect(() => {
    if (themeOpen) return
    if (previewTheme && previewTheme !== theme) applyTheme(theme)
    if (previewTheme) setPreviewTheme(null)
  }, [themeOpen, previewTheme, theme])

  React.useEffect(() => {
    if (collapsed) setThemeOpen(false)
  }, [collapsed])

  React.useEffect(() => {
    if (!themeOpen) return
    const onPointerDown = (e: MouseEvent) => {
      if (themeRef.current && !themeRef.current.contains(e.target as Node)) {
        setThemeOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setThemeOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [themeOpen])

  const sorted = React.useMemo(
    () =>
      [...conversations].sort(
        (a, b) =>
          Number(!!b.pinned) - Number(!!a.pinned) ||
          (b.updatedAt ?? 0) - (a.updatedAt ?? 0)
      ),
    [conversations]
  )

  const q = query.trim().toLowerCase()
  // Default: only pinned + the present session. Everything else stays
  // behind "See more" (searching always shows every match).
  const hiddenCount = sorted.filter(
    (c) => !c.pinned && c.id !== activeId
  ).length
  const visible = q
    ? sorted.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.messages.some((m) => m.content.toLowerCase().includes(q))
      )
    : showAllHistory
      ? sorted
      : sorted.filter((c) => c.pinned || c.id === activeId)

  return (
    <aside
      className={`${
        collapsed ? "w-0 -ml-px" : "w-72"
      } flex h-full shrink-0 flex-col border-r border-edge bg-panel/70 backdrop-blur transition-all duration-300 overflow-hidden`}
    >
      <div className="p-4">
        <button
          onClick={onNew}
          className="group flex w-full items-center justify-between rounded-xl border border-arc/30 bg-arc/10 px-4 py-3 text-sm font-medium text-arc-bright transition hover:border-arc/60 hover:bg-arc/20 hover:shadow-glow"
        >
          <span className="flex items-center gap-2">
            <span className="text-lg leading-none">＋</span> New chat
          </span>
          <kbd className="rounded border border-edge bg-void px-1.5 py-0.5 font-mono text-[10px] text-ink-500">
            Ctrl K
          </kbd>
        </button>
      </div>

      {/* History search */}
      <div className="px-3 pb-1 pt-1">
        <div className="flex items-center gap-2 rounded-lg border border-edge bg-void/50 px-2.5 py-2">
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5 shrink-0 text-ink-600"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search history…"
            aria-label="Search chat history"
            className="min-w-0 flex-1 bg-transparent text-xs text-ink-200 placeholder:text-ink-600 focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear history search"
              className="shrink-0 text-ink-600 transition hover:text-ink-300"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      <div className="px-4 pb-2 pt-3 text-[11px] font-semibold uppercase tracking-widest text-ink-500">
        History
      </div>

      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-4">
        {conversations.length === 0 && (
          <p className="px-3 py-6 text-sm text-ink-600">
            No conversations yet. Ask me anything to begin.
          </p>
        )}
        {conversations.length > 0 && visible.length === 0 && (
          <p className="px-3 py-6 text-sm text-ink-600">
            No chats match “{query.trim()}”.
          </p>
        )}
        {visible.map((c) => (
          <div
            key={c.id}
            onClick={() => onSelect(c.id)}
            className={`group flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-2.5 text-sm transition ${
              c.id === activeId
                ? "border border-arc/30 bg-arc/10 text-ink-100"
                : "border border-transparent text-ink-400 hover:bg-edge/40 hover:text-ink-200"
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onTogglePin(c.id)
              }}
              aria-label={c.pinned ? "Unpin conversation" : "Pin conversation"}
              title={c.pinned ? "Unpin conversation" : "Pin conversation"}
              className={`shrink-0 rounded p-1 transition ${
                c.pinned
                  ? "text-arc-bright"
                  : "pointer-events-none text-ink-600 opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 hover:text-arc-bright focus-visible:pointer-events-auto focus-visible:opacity-100"
              }`}
            >
              <PinIcon filled={!!c.pinned} />
            </button>
            <span className="min-w-0 flex-1 truncate">{c.title}</span>
            <span className="hidden shrink-0 text-[10px] text-ink-600 group-hover:block">
              {timeAgo(c.updatedAt)}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onDelete(c.id)
              }}
              aria-label="Delete conversation"
              className="hidden shrink-0 rounded p-1 text-ink-600 hover:text-red-400 group-hover:block"
            >
              ✕
            </button>
          </div>
        ))}
        {!q && hiddenCount > 0 && (
          <button
            type="button"
            onClick={() => setShowAllHistory((v) => !v)}
            aria-expanded={showAllHistory}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-ink-500 transition hover:bg-edge/40 hover:text-arc-bright"
          >
            {showAllHistory ? "See less" : `See more (${hiddenCount} more)`}
            <span
              className={`text-[9px] transition-transform ${
                showAllHistory ? "rotate-180" : ""
              }`}
              aria-hidden="true"
            >
              ▾
            </span>
          </button>
        )}
      </nav>

      {/* Signed-in account session moved below Settings (end of sidebar) */}

      {/* Bottom navigation: About, Theme button (collapsed), Sign out, Settings */}
      <div className="shrink-0 p-2">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onOpenAbout}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-ink-400 transition hover:bg-edge/40 hover:text-ink-100"
          >
            <span className="w-4 text-center text-[14px]">ⓘ</span>
            About JARVIS
          </button>

          {/* Theme button — options appear only after clicking */}
          <div ref={themeRef} className="relative">
            <button
              type="button"
              onClick={() => setThemeOpen((o) => !o)}
              aria-expanded={themeOpen}
              aria-haspopup="listbox"
              aria-controls="sidebar-theme-menu"
              className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm transition ${
                themeOpen
                  ? "bg-edge/40 text-ink-100"
                  : "text-ink-400 hover:bg-edge/40 hover:text-ink-100"
              }`}
            >
              <span className="w-4 text-center text-[14px]">🎨</span>
              <span className="flex-1 text-left">Theme</span>
              <span className="font-mono text-[10px] text-ink-600">
                {activeTheme.name}
              </span>
              <span
                className={`text-[10px] text-ink-500 transition-transform ${
                  themeOpen ? "rotate-180" : ""
                }`}
                aria-hidden="true"
              >
                ▾
              </span>
            </button>

            {themeOpen && (
              <div
                id="sidebar-theme-menu"
                role="listbox"
                aria-label="Choose theme"
                onMouseLeave={() => {
                  // Leaving the list without selecting: revert the preview
                  // back to the committed theme (stable until click-select).
                  if (previewTheme && previewTheme !== theme) applyTheme(theme)
                  setPreviewTheme(null)
                }}
                className="absolute bottom-full left-0 right-0 z-40 mb-2 overflow-hidden rounded-xl border border-edge bg-panel p-1 shadow-2xl animate-fade-up"
              >
                <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-ink-500">
                  Choose theme
                </div>
                {THEMES.map((t) => {
                  const active = (previewTheme ?? theme) === t.id
                  const preview = () => {
                    setPreviewTheme(t.id)
                    applyTheme(t.id)
                  }
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      title={t.description}
                      onMouseEnter={preview}
                      onFocus={preview}
                      onClick={() => {
                        // Click = select: commit + persist, then close.
                        onThemeChange(t.id)
                        setPreviewTheme(null)
                        setThemeOpen(false)
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                        active
                          ? "bg-arc/10 text-arc-bright"
                          : "text-ink-400 hover:bg-edge/40 hover:text-ink-100"
                      }`}
                    >
                      <span className="flex shrink-0 items-center gap-0.5">
                        {t.colors.map((color, i) => (
                          <span
                            key={i}
                            className="h-2.5 w-2.5 rounded-full border border-black/20"
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 font-medium">
                          {t.name}
                          {t.animated && (
                            <span className="text-[9px] text-arc-bright" aria-hidden="true">
                              ✦
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block truncate text-[10px] text-ink-600">
                          {t.animated ? "Animated backdrop" : t.id === "light" ? "Bright workspace" : "Classic JARVIS"}
                        </span>
                      </span>
                      {active && (
                        <span className="text-[11px] text-arc-bright" aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {onOpenHelp && (
            <button
              type="button"
              onClick={onOpenHelp}
              aria-label="Help and commands"
              title="Help & commands"
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-ink-400 transition hover:bg-edge/40 hover:text-ink-100"
            >
              <span className="w-4 text-center text-[15px] font-semibold">?</span>
              Help &amp; commands
            </button>
          )}

          {onExportChat && (
            <button
              type="button"
              onClick={onExportChat}
              disabled={!canExport}
              aria-label="Export chat as Markdown"
              title="Export chat (.md)"
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-ink-400 transition hover:bg-edge/40 hover:text-ink-100 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-400"
            >
              <span className="w-4 text-center text-[15px]">↓</span>
              Export chat
            </button>
          )}

          {onOpenKnowledgeBase && (
            <button
              type="button"
              onClick={onOpenKnowledgeBase}
              aria-label="Open knowledge base"
              title="Knowledge base"
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-ink-400 transition hover:bg-edge/40 hover:text-ink-100"
            >
              <span className="w-4 text-center text-[14px]">📚</span>
              Knowledge base
            </button>
          )}

          {onOpenTerminal && (
            <button
              type="button"
              onClick={onOpenTerminal}
              aria-label="Open account terminal"
              title="Account terminal"
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-ink-400 transition hover:bg-edge/40 hover:text-ink-100"
            >
              <span className="w-4 text-center font-mono text-[13px]">&gt;_</span>
              Account terminal
            </button>
          )}

          <a
            href="https://github.com/shaikzeeshanX/JARVIS-AI/issues/new"
            target="_blank"
            rel="noreferrer"
            aria-label="Report an issue on GitHub"
            title="Report an issue"
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-ink-400 transition hover:bg-edge/40 hover:text-ink-100"
          >
            <span className="w-4 text-center text-[13px]">🐞</span>
            Report issue
          </a>

          <button
            type="button"
            onClick={onSignOut}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-ink-400 transition hover:bg-red-500/10 hover:text-red-300"
          >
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
            Sign out
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-ink-400 transition hover:bg-edge/40 hover:text-ink-100"
          >
            <span className="w-4 text-center text-[15px]">⚙</span>
            Settings
          </button>
        </div>
      </div>

      {/* Signed-in account session — pinned at the very bottom, below Settings */}
      <div className="shrink-0 px-2 pb-2">
        <div
          className="rounded-xl border border-edge bg-void/50 p-2.5 shadow-sm"
          aria-label="Signed-in account"
        >
          <div className="flex items-center gap-2.5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate text-xs font-semibold text-ink-100">
                  {username || "Signed in"}
                </span>
                <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-1.5 py-0.5 text-[9px] font-medium text-emerald-300">
                  Signed in
                </span>
              </div>
              <p
                className="mt-0.5 truncate text-[11px] text-ink-500"
                title={email ?? undefined}
              >
                {email || "Gmail not linked"}
              </p>
              <div className="mt-1.5 flex items-center gap-1.5 rounded-md border border-arc/25 bg-arc/10 px-1.5 py-1">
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
              size={44}
              showStatus
            />
          </div>
        </div>
      </div>
    </aside>
  )
}
