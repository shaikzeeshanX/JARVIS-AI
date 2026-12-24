"use client"

import * as React from "react"
import type { CommandIntent } from "@/lib/commands"
import type { Message, Source } from "@/lib/types"
import Markdown from "./Markdown"
import JarvisOrb from "@/components/JarvisOrb"
import CommandCard from "@/components/CommandCard"

function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "")
  } catch {
    return url
  }
}

function SourceChips({ sources }: { sources: Source[] }) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {sources.map((s, i) => (
        <a
          key={i}
          href={s.url}
          target="_blank"
          rel="noopener noreferrer"
          title={s.snippet || s.url}
          className="group flex max-w-[260px] items-center gap-2 rounded-lg border border-edge bg-panel/70 px-2.5 py-1.5 text-[11px] transition hover:border-arc/40 hover:bg-arc/5"
        >
          <span className="shrink-0 font-mono font-semibold text-arc-bright">
            [{i + 1}]
          </span>
          <span className="truncate text-ink-400 group-hover:text-ink-200">
            {s.title}
          </span>
          <span className="shrink-0 text-ink-600">{domainOf(s.url)}</span>
        </a>
      ))}
    </div>
  )
}

function DocChips({ docs }: { docs: string[] }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <span className="text-[10px] uppercase tracking-wider text-ink-600">
        from your library
      </span>
      {docs.map((d) => (
        <span
          key={d}
          className="max-w-[200px] truncate rounded-md border border-arc/30 bg-arc/10 px-2 py-0.5 text-[11px] text-arc-bright"
          title={d}
        >
          📄 {d}
        </span>
      ))}
    </div>
  )
}

function CommandCardView({ m }: { m: Message }) {
  const intent: CommandIntent = { kind: m.intent as any, say: m.content, card: true }
  return <CommandCard m={m} intent={intent} />
}

function Bubble({ m }: { m: Message }) {
  if (m.role === "user") {
    return (
      <div className="flex justify-end animate-fade-up">
        <div className="max-w-[85%] rounded-2xl rounded-br-md border border-arc/30 bg-arc/15 px-4 py-3 text-[15px] leading-7 text-ink-100">
          {m.content}
        </div>
      </div>
    )
  }
  if (m.intent) return <CommandCardView m={m} />
  return (
    <div className="flex gap-3 animate-fade-up">
      <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-arc/40 bg-arc/10 text-xs font-bold text-arc-bright">
        J
      </div>
      <div className="min-w-0 max-w-[92%] flex-1">
        <Markdown>{m.content}</Markdown>
        {m.docs && m.docs.length > 0 && <DocChips docs={m.docs} />}
        {m.sources && m.sources.length > 0 && (
          <SourceChips sources={m.sources} />
        )}
      </div>
    </div>
  )
}

export default function ChatView({
  messages,
  busy,
  speaking = false,
  listening = false,
  voiceLevel = 0,
  split = false,
  composer,
  chatOpen = true,
  onCloseChat,
  onOpenChat,
}: {
  messages: Message[]
  busy: boolean
  /** True while JARVIS is reading aloud — the cube zooms in on each phrase. */
  speaking?: boolean
  /** Mic is on — calm soft light-blue until you speak. */
  listening?: boolean
  /** Live mic level 0..1 — light-blue brightens while the user speaks. */
  voiceLevel?: number
  /** Presence mode: conversation + composer centered over the full view,
   *  with JARVIS's enlarged voice interface on the right half. */
  split?: boolean
  /** Chat input bar, centered across the voice UI and conversation. */
  composer?: React.ReactNode
  /** Whether the chat slide/panel is open. Closing it leaves only the voice UI. */
  chatOpen?: boolean
  onCloseChat?: () => void
  onOpenChat?: () => void
}) {
  const endRef = React.useRef<HTMLDivElement | null>(null)

  React.useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" })
  }, [messages, busy])

  const empty = messages.length === 0

  const bubbles = (
    <>
      {messages.map((m) => (
        <Bubble key={m.id} m={m} />
      ))}
      {busy && (
        <div className="flex items-center gap-3 text-sm text-ink-500">
          <div className="flex h-8 w-8 items-center justify-center rounded-full border border-arc/40 bg-arc/10">
            <span className="h-2 w-2 animate-pulse-soft rounded-full bg-arc-bright" />
          </div>
          <span className="animate-pulse-soft">JARVIS is thinking…</span>
        </div>
      )}
      <div ref={endRef} />
    </>
  )

  // ── Landing state: only the voice interface, no chat panel yet ──
  // The conversation split appears as soon as the user sends the first text.
  if (empty) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4 sm:p-6">
          <div className="aspect-square w-[min(76vh,760px)] max-w-full overflow-hidden">
            <JarvisOrb fill busy={busy} speaking={speaking} listening={listening} voiceLevel={voiceLevel} zoom={118} />
          </div>
        </div>
        {composer}
      </div>
    )
  }

  // ── Voice presence mode: 50 / 50 split after the first message ──
  // Conversation on the left half, enlarged JARVIS voice interface on the
  // right half, and the chat bar centered across the combined view.
  if (split) {
    return (
      <div className="relative flex min-h-0 flex-1 flex-col">
        {!chatOpen && onOpenChat && (
          <button
            type="button"
            onClick={onOpenChat}
            aria-label="Open chat panel"
            title="Open chat"
            className="absolute left-4 top-4 z-20 flex items-center gap-2 rounded-lg border border-edge bg-panel/85 px-3 py-2 text-xs font-medium text-ink-300 shadow-lg backdrop-blur transition hover:border-arc/40 hover:text-arc-bright"
          >
            <span aria-hidden="true">💬</span>
            Open chat
          </button>
        )}

        <div className="flex min-h-0 flex-1">
          {chatOpen && (
            <section className="flex min-h-0 min-w-0 flex-1 flex-col">
              <div className="flex shrink-0 items-center justify-between border-b border-edge bg-panel/30 px-4 py-2">
                <span className="font-mono text-[10px] uppercase tracking-widest text-ink-500">
                  Chat
                </span>
                {onCloseChat && (
                  <button
                    type="button"
                    onClick={onCloseChat}
                    aria-label="Close chat panel"
                    title="Close chat"
                    className="rounded-md p-1 text-ink-500 transition hover:bg-edge/50 hover:text-ink-200"
                  >
                    ✕
                  </button>
                )}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="mx-auto w-full max-w-3xl space-y-6 px-5 py-8 lg:pl-10">
                  {bubbles}
                </div>
              </div>
            </section>
          )}

          <aside
            className={`${
              chatOpen
                ? "hidden w-1/2 border-l border-edge lg:flex"
                : "flex w-full border-l-0"
            } shrink-0 items-center justify-center overflow-hidden bg-void/40 px-4 py-4`}
          >
            {/* Big cube frame, clipped so the pulse stays contained. */}
            <div
              className={`aspect-square ${
                chatOpen ? "w-[min(72vh,760px)]" : "w-[min(78vh,840px)]"
              } max-w-full overflow-hidden`}
            >
              <JarvisOrb fill busy={busy} speaking={speaking} listening={listening} voiceLevel={voiceLevel} zoom={122} />
            </div>
          </aside>
        </div>
        {composer}
      </div>
    )
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
          {bubbles}
        </div>
      </div>
      {composer}
    </div>
  )
}
