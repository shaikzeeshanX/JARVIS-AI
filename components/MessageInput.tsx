"use client"

import * as React from "react"
import {
  blobToWavBase64,
  describeMicError,
  pickRecorderMime,
  recordingSupported,
} from "@/lib/recorder"

/**
 * The single input JARVIS listens on. No upload buttons, no research toggles —
 * every capability is reached by speaking to JARVIS:
 *
 *   "choose files"      → JARVIS opens the file picker
 *   "show history"      → JARVIS opens the conversation history
 *   "stop / quit / end" → JARVIS halts speech and generation
 *   "be quiet / voice on" → mute / unmute
 *
 * Voice input records with MediaRecorder (works in Chrome/Edge/Firefox/Safari),
 * converts the clip to a small WAV in the browser, and transcribes it through
 * /api/transcribe. This avoids the browser SpeechRecognition API, which is
 * unsupported in Firefox and often blocked in privacy browsers.
 */

type MicState = "idle" | "requesting" | "recording" | "transcribing"

export default function MessageInput({
  onSend,
  onVoiceSend,
  busy,
  voiceOn,
  uploading,
}: {
  onSend: (text: string) => void
  /** A completed spoken line — auto-sent, and the signal that flips JARVIS
   *  into his side-of-screen presence mode. */
  onVoiceSend?: (text: string) => void
  busy: boolean
  voiceOn: boolean
  uploading: boolean
}) {
  const [value, setValue] = React.useState("")
  const [micState, setMicState] = React.useState<MicState>("idle")
  const [micError, setMicError] = React.useState("")
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null)

  // Keep the latest callbacks available to async recorder events.
  const propsRef = React.useRef({ onSend, onVoiceSend })
  propsRef.current = { onSend, onVoiceSend }
  const valueRef = React.useRef(value)
  valueRef.current = value

  // True when the textarea was empty at mic start — the box is then pure
  // dictation, so a completed line is sent straight to JARVIS.
  const pureDictationRef = React.useRef(false)
  const recorderRef = React.useRef<MediaRecorder | null>(null)
  const streamRef = React.useRef<MediaStream | null>(null)
  const chunksRef = React.useRef<Blob[]>([])
  const maxTimerRef = React.useRef<number | null>(null)
  const mountedRef = React.useRef(true)

  function clearMaxTimer() {
    if (maxTimerRef.current !== null) {
      window.clearTimeout(maxTimerRef.current)
      maxTimerRef.current = null
    }
  }

  function releaseStream() {
    const stream = streamRef.current
    streamRef.current = null
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop()
        } catch {
          /* already stopped */
        }
      }
    }
  }

  function stopRecording() {
    clearMaxTimer()
    const rec = recorderRef.current
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop()
        return
      } catch {
        /* fall through to cleanup */
      }
    }
    recorderRef.current = null
    releaseStream()
    if (mountedRef.current) setMicState("idle")
  }

  async function handleRecorderStop(rec: MediaRecorder) {
    clearMaxTimer()
    if (recorderRef.current === rec) recorderRef.current = null
    releaseStream()

    const chunks = chunksRef.current
    chunksRef.current = []
    if (!mountedRef.current) return

    const mime = rec.mimeType || chunks[0]?.type || "audio/webm"
    const blob = new Blob(chunks, { type: mime })
    if (blob.size < 1200) {
      setMicState("idle")
      setMicError("No audio was recorded. Please try again and speak after the mic turns red.")
      return
    }

    setMicState("transcribing")
    try {
      const wavBase64 = await blobToWavBase64(blob)
      const res = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audio: wavBase64, mimeType: "audio/wav" }),
      })
      const data = (await res.json().catch(() => ({}))) as { text?: unknown; error?: unknown }
      if (!mountedRef.current) return
      if (!res.ok) {
        throw new Error(
          typeof data.error === "string" ? data.error : "I couldn't transcribe that recording."
        )
      }
      const text = typeof data.text === "string" ? data.text.trim() : ""
      if (!text) throw new Error("I couldn't hear any speech. Please try again.")

      if (pureDictationRef.current) {
        const { onVoiceSend, onSend } = propsRef.current
        ;(onVoiceSend ?? onSend)(text)
        setValue("")
        if (textareaRef.current) textareaRef.current.style.height = "auto"
      } else {
        setValue((prev) => `${prev} ${text}`.trim())
      }
    } catch (err) {
      if (mountedRef.current) {
        setMicError(
          err instanceof Error
            ? err.message
            : "Couldn't transcribe the recording. Please try again."
        )
      }
    } finally {
      if (mountedRef.current) setMicState("idle")
    }
  }

  async function toggleMic() {
    if (micState === "requesting" || micState === "transcribing") return
    if (micState === "recording") {
      stopRecording()
      return
    }

    setMicError("")
    if (!recordingSupported()) {
      setMicError(
        "Voice input isn't supported in this browser. Use a recent Chrome, Edge, Firefox or Safari over HTTPS."
      )
      return
    }

    pureDictationRef.current = !valueRef.current.trim()
    setMicState("requesting")

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
    } catch (err) {
      if (!mountedRef.current) return
      setMicError(describeMicError(err))
      setMicState("idle")
      return
    }

    if (!mountedRef.current) {
      for (const track of stream.getTracks()) track.stop()
      return
    }

    try {
      const mime = pickRecorderMime()
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
      streamRef.current = stream
      chunksRef.current = []
      recorderRef.current = rec
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data)
      }
      rec.onerror = () => {
        if (mountedRef.current) setMicError("Recording failed. Please try again.")
      }
      rec.onstop = () => {
        void handleRecorderStop(rec)
      }
      rec.start(250)
      setMicState("recording")
      maxTimerRef.current = window.setTimeout(() => {
        stopRecording()
      }, 60_000)
    } catch (err) {
      releaseStream()
      recorderRef.current = null
      chunksRef.current = []
      setMicState("idle")
      setMicError(describeMicError(err))
    }
  }

  React.useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      clearMaxTimer()
      const rec = recorderRef.current
      if (rec && rec.state !== "inactive") {
        rec.onstop = null
        rec.ondataavailable = null
        rec.onerror = null
        try {
          rec.stop()
        } catch {
          /* already stopped */
        }
      }
      recorderRef.current = null
      releaseStream()
    }
  }, [])

  const submit = () => {
    const text = value.trim()
    // Commands like "stop" must go through even while JARVIS is working —
    // the app decides what to do with them.
    if (!text) return
    onSend(text)
    setValue("")
    if (textareaRef.current) textareaRef.current.style.height = "auto"
  }

  const recording = micState === "recording"
  const micBusy = micState === "requesting" || micState === "transcribing"
  const placeholder =
    micState === "recording"
      ? "Listening… tap the mic again when you're done"
      : micState === "transcribing"
        ? "Transcribing your voice…"
        : uploading
          ? "JARVIS is reading your files…"
          : "Talk to JARVIS — or type a command…"

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-6">
      <div
        className={`flex items-end gap-2 rounded-2xl border bg-panel/90 p-2 shadow-glow backdrop-blur transition ${
          recording ? "border-red-400/60" : "border-edge focus-within:border-arc/50"
        }`}
      >
        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            e.target.style.height = "auto"
            e.target.style.height = Math.min(e.target.scrollHeight, 200) + "px"
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
          placeholder={placeholder}
          className="max-h-[200px] flex-1 resize-none bg-transparent px-2 py-2.5 text-[15px] text-slate-200 placeholder:text-slate-600 focus:outline-none"
        />

        {/* Microphone */}
        <button
          type="button"
          onClick={() => void toggleMic()}
          disabled={micBusy}
          title={
            micState === "recording"
              ? "Stop recording and transcribe"
              : micState === "transcribing"
                ? "Transcribing…"
                : micState === "requesting"
                  ? "Waiting for microphone permission…"
                  : "Speak to JARVIS"
          }
          aria-label={
            micState === "recording"
              ? "Stop recording"
              : micState === "transcribing"
                ? "Transcribing voice input"
                : "Start voice input"
          }
          className={`mb-1 rounded-xl p-2.5 transition ${
            recording
              ? "bg-red-500/20 text-red-400 animate-pulse-soft"
              : micBusy
                ? "cursor-wait text-slate-400"
                : "text-slate-400 hover:bg-edge/50 hover:text-arc-bright"
          }`}
        >
          {recording ? "⏹" : micBusy ? "…" : "🎤"}
        </button>

        {/* Send */}
        <button
          type="button"
          onClick={submit}
          disabled={!value.trim()}
          className="mb-1 rounded-xl bg-arc px-4 py-2.5 text-sm font-semibold text-void shadow-glow transition hover:bg-arc-bright disabled:cursor-not-allowed disabled:bg-edge disabled:text-slate-600 disabled:shadow-none"
        >
          {busy ? "…" : "Send"}
        </button>
      </div>

      {micError && (
        <div className="mt-2 flex items-start justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-[11px] leading-relaxed text-red-300">
          <span>⚠ {micError}</span>
          <button
            type="button"
            onClick={() => setMicError("")}
            className="shrink-0 text-red-300/70 transition hover:text-red-200"
            aria-label="Dismiss microphone error"
          >
            ✕
          </button>
        </div>
      )}

      <div className="mt-2 flex items-center justify-between px-2 text-[11px] text-slate-600">
        <span className="hidden sm:inline">
          {recording
            ? "Recording… tap ⏹ to finish and send"
            : "Tap 🎤 to speak · or say “choose files” · “show history” · “stop”"}
        </span>
        <span className="sm:hidden">
          {recording ? "Tap ⏹ when done" : "Speak or type a command"}
        </span>
        <span className="font-mono">jarvis v0.4 · voice os</span>
      </div>
    </div>
  )
}
