"use client"

import * as React from "react"
import type { Conversation } from "@/lib/types"
import { THEMES, type ThemeId } from "@/lib/theme"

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
  onSignOut,
  collapsed,
  theme,
  onThemeChange,
}: {
  conversations: Conversation[]
  activeId: string | null
  onNew: () => void
  onSelect: (id: string) => void
  onDelete: (id: string) => void
  onTogglePin: (id: string) => void
  onOpenSettings: () => void
  onSignOut: () => void
  collapsed: boolean
  theme: ThemeId
  onThemeChange: (theme: ThemeId) => void
}) {
  const [query, setQuery] = React.useState("")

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
  const visible = q
    ? sorted.filter(
        (c) =>
          c.title.toLowerCase().includes(q) ||
          c.messages.some((m) => m.content.toLowerCase().includes(q))
      )
    : sorted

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

      {/* Navigation */}
      <nav className="space-y-1 border-y border-edge p-2">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-ink-400 transition hover:bg-edge/40 hover:text-ink-100"
        >
          <span className="w-4 text-center text-[15px]">⚙</span>
          Settings
        </button>

        {/* Theme switcher */}
        <div className="pt-1">
          <div className="flex items-center justify-between px-3 pb-1.5 pt-1">
            <span className="text-[10px] font-semibold uppercase tracking-widest text-ink-500">
              Theme
            </span>
            {THEMES.find((t) => t.id === theme)?.animated && (
              <span className="text-[9px] font-medium text-arc-bright">
                ✦ animated
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1">
            {THEMES.map((t) => {
              const active = theme === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onThemeChange(t.id)}
                  title={t.description}
                  aria-pressed={active}
                  className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-[11px] transition ${
                    active
                      ? "border-arc/50 bg-arc/10 text-arc-bright shadow-glow"
                      : "border-edge/70 bg-void/30 text-ink-400 hover:border-arc/30 hover:bg-edge/30 hover:text-ink-100"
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
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  {t.animated && (
                    <span className="text-[9px] text-arc-bright" aria-hidden="true">
                      ✦
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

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
      </nav>

      {/* History search */}
      <div className="px-3 pt-3">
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

      <nav className="flex-1 space-y-1 overflow-y-auto px-2 pb-4">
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
                  : "text-ink-600 opacity-60 hover:text-arc-bright group-hover:opacity-100"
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
      </nav>

      <div className="border-t border-edge p-4 text-[11px] leading-5 text-ink-600">
        <span className="mr-1">🔒</span>
        Chats and uploaded documents stay private in this browser. Pin important
        chats to keep them on top.
      </div>
    </aside>
  )
}
