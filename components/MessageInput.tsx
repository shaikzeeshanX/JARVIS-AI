"use client"

import * as React from "react"
import {
  blobToWavBase64,
  describeMicError,
  pickRecorderMime,
  recordingSupported,
} from "@/lib/recorder"
import {
  MAX_UPLOAD_FILES,
  MAX_UPLOAD_TOTAL_MB,
  UPLOAD_TYPES_LABEL,
} from "@/lib/uploadLimits"
import { detectCommand } from "@/lib/commands"

/**
 * The single input JARVIS listens on: type, speak, or use the ＋ menu to
 * upload documents for JARVIS to read and remember.
 *
 *   ＋ menu             → upload PDF/DOCX/PPTX/TXT/MD/CSV/JSON or open library
 *   "choose files"      → JARVIS opens the file picker too
 *   "show history"      → JARVIS opens the conversation history
 *   "stop / quit / end" → JARVIS halts speech and generation
 *   "be quiet / voice on" → mute / unmute
 *
 * Voice input records with MediaRecorder (works in Chrome/Edge/Firefox/Safari),
 * converts the clip to a small WAV in the browser, and transcribes it through
 * /api/transcribe. This avoids the browser SpeechRecognition API, which is
 * unsupported in Firefox and often blocked in privacy browsers.
 *
 * Mic behaviour: tap 🎤 once and JARVIS keeps listening — continuously,
 * across turns and even while he replies. When you finish a sentence (short
 * silence) it transcribes + answers automatically. It NEVER turns itself
 * off: listening ends only when you tap the mic again or say an end phrase
 * ("stop chat", "end voice", "end vc", "stop"). If you speak while JARVIS
 * is speaking, he stops mid-sentence and your words become the next turn
 * (barge-in; echoes of his own voice are ignored). Speech heard while he
 * is generating is queued and delivered the moment he finishes.
 */

type MicState = "idle" | "requesting" | "recording" | "transcribing" | "paused"

const MAX_UTTERANCE_MS = 180_000
const SPEECH_LEVEL = 0.016
const MIN_VOICED_MS = 240
const WAVE_BARS = 44

export default function MessageInput({
  onSend,
  onVoiceSend,
  onPickFiles,
  onPickFolder,
  onOpenLibrary,
  busy,
  speaking = false,
  onListeningChange,
  onVoiceLevel,
  voiceLevel,
  research = false,
  lastAssistantText = "",
  voiceOn,
  uploading,
  uploadError,
  onDismissUploadError,
  language = "en",
}: {
  onSend: (text: string) => void
  /** A completed spoken line — auto-sent, and the signal that flips JARVIS
   *  into his side-of-screen presence mode. */
  onVoiceSend?: (text: string) => void
  /** Opens the hidden file picker (the ＋ menu's upload option). */
  onPickFiles?: () => void
  /** Opens the hidden folder picker (subject to the same batch limits). */
  onPickFolder?: () => void
  /** Opens the knowledge library panel. */
  onOpenLibrary?: () => void
  busy: boolean
  voiceOn: boolean
  uploading: boolean
  uploadError?: string
  onDismissUploadError?: () => void
  /** True while JARVIS is generating a reply — mic pauses, then resumes. */
  speaking?: boolean
  /** Notifies the shell when continuous listening turns on/off (voice UI). */
  onListeningChange?: (active: boolean) => void
  /** Live mic level 0..1 while speaking (drives calm light-blue brightening). */
  onVoiceLevel?: (level: number) => void
  /** Live mic level 0..1 from the shell — drives the in-bar waveform. */
  voiceLevel?: number
  /** Research session — bar accents turn light green. */
  research?: boolean
  /** Latest JARVIS reply text — used to spot mic echo during barge-in. */
  lastAssistantText?: string
  /** Selected assistant language code, forwarded to voice transcription. */
  language?: string
}) {
  const [value, setValue] = React.useState("")
  const [micState, setMicState] = React.useState<MicState>("idle")
  const [micError, setMicError] = React.useState("")
  const [menuOpen, setMenuOpen] = React.useState(false)
  const [levelHistory, setLevelHistory] = React.useState<number[]>([])
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null)
  const menuRef = React.useRef<HTMLDivElement | null>(null)

  React.useEffect(() => {
    if (!menuOpen) return
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false)
    }
    document.addEventListener("mousedown", onPointerDown)
    window.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("mousedown", onPointerDown)
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [menuOpen])

  // Keep the latest callbacks available to async recorder events.
  const propsRef = React.useRef({ onSend, onVoiceSend })
  propsRef.current = { onSend, onVoiceSend }
  const valueRef = React.useRef(value)
  valueRef.current = value
  const busyRef = React.useRef(busy)
  busyRef.current = busy
  const speakingRef = React.useRef(speaking)
  speakingRef.current = speaking
  const listeningChangeRef = React.useRef(onListeningChange)
  listeningChangeRef.current = onListeningChange
  const voiceLevelChangeRef = React.useRef(onVoiceLevel)
  voiceLevelChangeRef.current = onVoiceLevel
  const lastAssistantRef = React.useRef(lastAssistantText)
  lastAssistantRef.current = lastAssistantText
  const lastLevelSentRef = React.useRef(0)

  // Continuous listening: the mic stream stays open until the user turns it
  // off (or says "stop"). Each utterance is auto-sent after a short silence.
  const [listening, setListening] = React.useState(false)
  const listeningRef = React.useRef(false)
  const processingRef = React.useRef(false)
  const recorderRef = React.useRef<MediaRecorder | null>(null)
  const streamRef = React.useRef<MediaStream | null>(null)
  const chunksRef = React.useRef<Blob[]>([])
  const monitorTimerRef = React.useRef<number | null>(null)
  const resumeTimerRef = React.useRef<number | null>(null)
  const audioCtxRef = React.useRef<AudioContext | null>(null)
  const audioSourceRef = React.useRef<MediaStreamAudioSourceNode | null>(null)
  const analyserRef = React.useRef<AnalyserNode | null>(null)
  const utteranceStartRef = React.useRef(0)
  const lastSoundAtRef = React.useRef(0)
  const hasSpeechRef = React.useRef(false)
  const smoothedLevelRef = React.useRef(0)
  const voicedPollsRef = React.useRef(0)
  const voicedMsRef = React.useRef(0)
  const chunkOverlappedSpeechRef = React.useRef(false)
  const lastSpeakingAtRef = React.useRef(0)
  const discardChunkRef = React.useRef(false)
  // Speech captured while JARVIS is generating — delivered when he finishes.
  const pendingRef = React.useRef<string | null>(null)
  const mountedRef = React.useRef(true)

  React.useEffect(() => {
    listeningChangeRef.current?.(listening)
  }, [listening])

  function clearMonitor() {
    if (monitorTimerRef.current !== null) {
      window.clearInterval(monitorTimerRef.current)
      monitorTimerRef.current = null
    }
  }

  function clearResume() {
    if (resumeTimerRef.current !== null) {
      window.clearTimeout(resumeTimerRef.current)
      resumeTimerRef.current = null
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

  function closeLevelMonitor() {
    try {
      audioSourceRef.current?.disconnect()
    } catch {
      /* already disconnected */
    }
    audioSourceRef.current = null
    analyserRef.current = null
    const ctx = audioCtxRef.current
    audioCtxRef.current = null
    if (ctx) void ctx.close().catch(() => {})
  }

  /** Fully end a listening session: stop capture, close mic + analyser. */
  function cleanupMicSession() {
    clearMonitor()
    clearResume()
    recorderRef.current = null
    chunksRef.current = []
    hasSpeechRef.current = false
    discardChunkRef.current = false
    // pendingRef intentionally kept: a line queued while JARVIS was busy
    // is delivered by the busy/speaking effect even after the mic session ends.
    closeLevelMonitor()
    releaseStream()
    if (mountedRef.current) setMicState("idle")
  }

  function setupLevelMonitor(stream: MediaStream) {
    closeLevelMonitor()
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      if (!AudioCtor) return
      const ctx = new AudioCtor()
      const source = ctx.createMediaStreamSource(stream)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      source.connect(analyser)
      audioCtxRef.current = ctx
      audioSourceRef.current = source
      analyserRef.current = analyser
      void ctx.resume().catch(() => {})
    } catch {
      analyserRef.current = null
    }
  }

  function currentLevel(): number {
    const analyser = analyserRef.current
    if (!analyser) return 0
    const data = new Uint8Array(analyser.fftSize)
    analyser.getByteTimeDomainData(data)
    let sum = 0
    for (let i = 0; i < data.length; i++) {
      const v = (data[i] - 128) / 128
      sum += v * v
    }
    return Math.sqrt(sum / data.length)
  }

  /** Report normalized mic level to the shell (throttled; always sends 0). */
  function notifyVoiceLevel(rawLevel: number) {
    const cb = voiceLevelChangeRef.current
    if (!cb || !mountedRef.current) return
    const level = Math.max(0, Math.min(1, (rawLevel - 0.006) / 0.15))
    const prev = lastLevelSentRef.current
    if (level === 0) {
      if (prev === 0) return
    } else if (Math.abs(level - prev) < 0.12) {
      return
    }
    lastLevelSentRef.current = level
    cb(level)
  }

  /** Stop the current utterance chunk; onstop decides send vs discard. */
  function finishUtterance(discard: boolean) {
    notifyVoiceLevel(0)
    clearMonitor()
    discardChunkRef.current = discard
    const rec = recorderRef.current
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop()
        return
      } catch {
        /* fall through */
      }
    }
    recorderRef.current = null
    chunksRef.current = []
    listeningRef.current = false
    setListening(false)
    cleanupMicSession()
  }

  function discardCurrentUtterance() {
    finishUtterance(true)
  }

  /** Explicit voice-session end phrases: "end voice", "end vc", "stop chat"… */
  function isEndListeningCommand(text: string): boolean {
    const t = text.trim().toLowerCase().replace(/[.!?]+$/, "").replace(/\s+/g, " ")
    if (/^(end|stop|close|exit)\s+(voice|vc|mic|microphone|listening|chat|conversation)$/.test(t)) return true
    if (/^(mic|microphone|listening)\s+off$/.test(t)) return true
    if (/^turn off\s+(the\s+)?(mic|microphone|listening|vc)$/.test(t)) return true
    const intent = detectCommand(text)
    return intent?.kind === "stop" || intent?.kind === "logout"
  }

  /**
   * True when transcribed text is very likely JARVIS's own voice echoing
   * back into the mic: a word-for-word chunk of his current reply.
   */
  function looksLikeEcho(text: string): boolean {
    const last = lastAssistantRef.current
    if (!last) return false
    const norm = (s: string) =>
      s
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]+/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
    const t = norm(text)
    const a = norm(last)
    if (!t || !a || t.length < 12) return false
    return a.includes(t)
  }

  function monitorUtterance(rec: MediaRecorder) {
    // Capture never pauses while listening is on — even during JARVIS's
    // reply. Completed utterances are routed in handleRecorderStop
    // (stop/end barges in; normal speech queues or is discarded while he
    // is speaking so the mic never loops his own voice back).
    if (recorderRef.current !== rec || processingRef.current) return
    const now = Date.now()
    if (speakingRef.current) {
      chunkOverlappedSpeechRef.current = true
      lastSpeakingAtRef.current = now
    }
    const analyser = analyserRef.current
    if (analyser) {
      // Smooth the level so quiet voices register steadily and lone clicks
      // / key taps don't count as speech.
      smoothedLevelRef.current = smoothedLevelRef.current * 0.55 + currentLevel() * 0.45
      const lvl = smoothedLevelRef.current
      notifyVoiceLevel(lvl)
      if (lvl > SPEECH_LEVEL) {
        voicedPollsRef.current += 1
        voicedMsRef.current += 120
        lastSoundAtRef.current = now
        // Require sustained voicing (~2 polls) before counting as speech,
        // so noise spikes and clicks never trigger a fake turn.
        if (voicedPollsRef.current >= 2) hasSpeechRef.current = true
      } else {
        voicedPollsRef.current = 0
      }
      // Manual voice-note flow: never auto-send on a pause and never
      // discard a silent window — keep listening carefully until the
      // user taps ■ (sendCurrentUtterance) or the safety cap hits.
      if (now - utteranceStartRef.current >= MAX_UTTERANCE_MS) {
        listeningRef.current = false
        setListening(false)
        finishUtterance(false)
      }
    } else if (now - utteranceStartRef.current >= MAX_UTTERANCE_MS) {
      // No analyser available: still wait for the user, up to the cap.
      listeningRef.current = false
      setListening(false)
      finishUtterance(false)
    }
  }

  function beginUtterance() {
    const stream = streamRef.current
    if (!stream || !listeningRef.current || !mountedRef.current) return
    try {
      const mime = pickRecorderMime()
      const rec = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream)
      chunksRef.current = []
      recorderRef.current = rec
      discardChunkRef.current = false
      hasSpeechRef.current = false
      smoothedLevelRef.current = 0
      voicedPollsRef.current = 0
      voicedMsRef.current = 0
      chunkOverlappedSpeechRef.current = false
      utteranceStartRef.current = Date.now()
      lastSoundAtRef.current = Date.now()
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data)
      }
      rec.onerror = () => {
        if (mountedRef.current) setMicError("Recording failed. Please try again.")
        finishUtterance(true)
      }
      rec.onstop = () => {
        void handleRecorderStop(rec)
      }
      rec.start(250)
      setMicState("recording")
      clearMonitor()
      monitorTimerRef.current = window.setInterval(() => monitorUtterance(rec), 120)
    } catch (err) {
      if (mountedRef.current) setMicError(describeMicError(err))
      listeningRef.current = false
      setListening(false)
      cleanupMicSession()
    }
  }

  /** Turn continuous listening off (discards any partial utterance). */
  function stopListening() {
    listeningRef.current = false
    setListening(false)
    clearResume()
    if (processingRef.current) {
      // Let the in-flight transcription finish; its handler will clean up
      // and will not restart listening because listeningRef is now false.
      return
    }
    const rec = recorderRef.current
    if (rec && rec.state !== "inactive") {
      discardCurrentUtterance()
      return
    }
    cleanupMicSession()
  }

  async function handleRecorderStop(rec: MediaRecorder) {
    clearMonitor()
    if (recorderRef.current === rec) recorderRef.current = null

    const discard = discardChunkRef.current
    discardChunkRef.current = false
    const chunks = chunksRef.current
    chunksRef.current = []
    if (!mountedRef.current) return

    if (discard) {
      // Manual flow: a discarded chunk ends the mic session (no auto-restart).
      listeningRef.current = false
      setListening(false)
      cleanupMicSession()
      return
    }

    const mime = rec.mimeType || chunks[0]?.type || "audio/webm"
    const blob = new Blob(chunks, { type: mime })
    if (
      blob.size < 1200 ||
      (analyserRef.current && voicedMsRef.current < MIN_VOICED_MS)
    ) {
      // Too little real voicing (click/noise blip) — never transcribe it,
      // so room noise can't hallucinate fake user words.
      listeningRef.current = false
      setListening(false)
      cleanupMicSession()
      return
    }

    processingRef.current = true
    setMicState("transcribing")
    let sentNow = false
    try {
      const wavBase64 = await blobToWavBase64(blob)
      const res = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audio: wavBase64, mimeType: "audio/wav", language }),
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

      const sendLine = (line: string) => {
        const { onVoiceSend, onSend } = propsRef.current
        ;(onVoiceSend ?? onSend)(line)
      }

      if (isEndListeningCommand(text)) {
        // "stop chat" / "end voice" / "end vc" / "stop": end the voice
        // session and stop JARVIS (the page understands these as stop).
        // This is the ONLY spoken way listening ends — never automatic.
        listeningRef.current = false
        setListening(false)
        pendingRef.current = null
        sendLine(text)
        sentNow = true
      } else if (!valueRef.current.trim()) {
        const heardDuringSpeech = speakingRef.current || chunkOverlappedSpeechRef.current
        const isEcho =
          looksLikeEcho(text) &&
          (chunkOverlappedSpeechRef.current ||
            Date.now() - lastSpeakingAtRef.current < 20_000)
        if (isEcho) {
          // JARVIS heard his own voice through the speakers — discard it
          // silently so he never takes words by himself or loops replies.
        } else if (heardDuringSpeech) {
          // Barge-in: the user talks over JARVIS's spoken reply. Stop his
          // speech/generation at once and queue the user's words as the
          // next turn (delivered by the effect below the moment he stops).
          // Stop/end phrases were already handled above.
          const words = text.trim().split(/\s+/).filter(Boolean)
          if (words.length >= 2) {
            sendLine("stop")
            pendingRef.current = text
          }
        } else if (busyRef.current) {
          // Still generating his reply: hold the line and deliver it the
          // moment he finishes (see the busy/speaking effect above).
          pendingRef.current = text
        } else {
          // Empty composer = conversation mode: speak straight to JARVIS.
          sendLine(text)
          sentNow = true
          setValue("")
          if (textareaRef.current) textareaRef.current.style.height = "auto"
        }
      } else if (
        looksLikeEcho(text) &&
        (chunkOverlappedSpeechRef.current ||
          Date.now() - lastSpeakingAtRef.current < 20_000)
      ) {
        // Echo of JARVIS's own voice while dictating — don't append it.
      } else {
        // Composer already has a draft = dictation mode: append, don't send.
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
      processingRef.current = false
      if (!mountedRef.current) return
      // Manual voice-note flow: the session ends after each completed
      // note. A line queued while JARVIS was busy stays in pendingRef and
      // is delivered by the busy/speaking effect when he becomes free.
      void sentNow
      listeningRef.current = false
      setListening(false)
      cleanupMicSession()
    }
  }

  async function toggleMic() {
    if (micState === "requesting") return
    if (listeningRef.current) {
      // Dictation mode (draft present, so no ■ button): tap again to
      // finish — the heard words are appended to the draft, not discarded.
      sendCurrentUtterance()
      return
    }
    if (processingRef.current) return

    setMicError("")
    if (!recordingSupported()) {
      setMicError(
        "Voice input isn't supported in this browser. Use a recent Chrome, Edge, Firefox or Safari over HTTPS."
      )
      return
    }

    listeningRef.current = true
    setListening(true)
    setMicState("requesting")

    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
    } catch (err) {
      listeningRef.current = false
      setListening(false)
      if (!mountedRef.current) return
      setMicError(describeMicError(err))
      setMicState("idle")
      return
    }

    if (!mountedRef.current || !listeningRef.current) {
      for (const track of stream.getTracks()) track.stop()
      return
    }

    streamRef.current = stream
    setupLevelMonitor(stream)
    beginUtterance()
  }

  /** Waveform stop/send: flush the current utterance (transcribe + reply)
   *  instead of discarding it like a plain mic-off tap. */
  function sendCurrentUtterance() {
    if (processingRef.current) {
      // Transcription already in flight — letting it finish sends the line;
      // turning listening off stops it restarting afterwards.
      stopListening()
      return
    }
    const rec = recorderRef.current
    if (rec && rec.state !== "inactive" && hasSpeechRef.current) {
      listeningRef.current = false
      setListening(false)
      finishUtterance(false)
      return
    }
    if (rec && rec.state !== "inactive") {
      setMicError("I didn't hear any speech in that recording. Please try again.")
    }
    stopListening()
  }

  // Capture runs continuously while listening is on. Speech heard while
  // JARVIS was generating is delivered here, the moment he finishes, so
  // hands-free conversation keeps flowing turn after turn without ever
  // switching the mic off on its own.
  React.useEffect(() => {
    busyRef.current = busy
    speakingRef.current = speaking
    if (speaking) lastSpeakingAtRef.current = Date.now()
    if (processingRef.current) return
    if (!busy && !speaking && pendingRef.current) {
      const text = pendingRef.current
      pendingRef.current = null
      const { onVoiceSend, onSend } = propsRef.current
      ;(onVoiceSend ?? onSend)(text)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, speaking])

  React.useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      listeningRef.current = false
      listeningChangeRef.current?.(false)
      clearMonitor()
      clearResume()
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
      closeLevelMonitor()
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
  const micActive = listening || recording || micState === "paused" || micState === "transcribing"
  const micBusy = micState === "requesting"
  const placeholder =
    micState === "recording"
      ? value.trim()
        ? "Listening… speak, then tap the mic again to add your words"
        : "Listening… speak freely, then tap ■ to send"
      : micState === "paused"
        ? "Mic on — waiting for JARVIS to finish, then listening again…"
        : micState === "transcribing"
          ? "Heard you — transcribing…"
          : micState === "requesting"
            ? "Waiting for microphone permission…"
            : uploading
              ? "JARVIS is reading your files…"
              : research
                ? "Research: ask JARVIS anything…"
                : "Ask JARVIS..."

  // Voice mode: while listening with no typed draft, the bar shows a live
  // waveform instead of the textarea — bars stay tiny/dim in silence and
  // grow bold with the user's voice level.
  const showWaveform = micActive && !value.trim()
  const bars = [
    ...Array.from({ length: Math.max(0, WAVE_BARS - levelHistory.length) }, () => 0),
    ...levelHistory,
  ].slice(-WAVE_BARS)

  React.useEffect(() => {
    if (voiceLevel === undefined) return
    setLevelHistory((prev) => [...prev.slice(-(WAVE_BARS - 1)), voiceLevel])
  }, [voiceLevel])

  React.useEffect(() => {
    if (!micActive) setLevelHistory([])
  }, [micActive])

  return (
    <div className="sticky bottom-0 z-20 mx-auto w-full max-w-2xl shrink-0 px-3 pb-6 pt-1">
      <div ref={menuRef} className="relative">
        {menuOpen && (
          <div className="absolute bottom-full left-0 z-30 mb-2 w-72 overflow-hidden rounded-xl border border-edge bg-panel shadow-2xl animate-fade-up">
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false)
                onPickFiles?.()
              }}
              className="flex w-full items-start gap-3 px-3.5 py-3 text-left transition hover:bg-edge/40"
            >
              <span className="mt-0.5 text-base leading-none">📎</span>
              <span className="min-w-0">
                <span className="block text-sm font-medium text-ink-200">
                  Upload files
                </span>
                <span className="mt-0.5 block text-[11px] leading-4 text-ink-500">
                  {UPLOAD_TYPES_LABEL} — JARVIS reads and memorizes them.
                </span>
              </span>
            </button>
            {onPickFolder && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onPickFolder()
                }}
                className="flex w-full items-start gap-3 border-t border-edge px-3.5 py-3 text-left transition hover:bg-edge/40"
              >
                <span className="mt-0.5 text-base leading-none">📁</span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink-200">
                    Upload folder
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-4 text-ink-500">
                    Pick a folder — large folders must be split into batches.
                  </span>
                </span>
              </button>
            )}
            {onOpenLibrary && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenLibrary()
                }}
                className="flex w-full items-start gap-3 border-t border-edge px-3.5 py-3 text-left transition hover:bg-edge/40"
              >
                <span className="mt-0.5 text-base leading-none">📚</span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink-200">
                    Open knowledge base
                  </span>
                  <span className="mt-0.5 block text-[11px] leading-4 text-ink-500">
                    See or remove documents JARVIS has memorized.
                  </span>
                </span>
              </button>
            )}
            <p className="border-t border-edge px-3.5 py-2 text-[10px] leading-4 text-ink-600">
              Max {MAX_UPLOAD_FILES} files and {MAX_UPLOAD_TOTAL_MB} MB per upload.
              Split larger folders into smaller batches.
            </p>
          </div>
        )}

        <div
          className={`flex items-end gap-1.5 rounded-2xl border bg-panel/95 p-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.18)] backdrop-blur transition ${
            micActive
              ? research
                ? "border-emerald-300/60 shadow-[0_2px_12px_rgba(16,185,129,0.22)]"
                : "border-sky-300/60 shadow-[0_2px_12px_rgba(56,189,248,0.20)]"
              : "border-edge focus-within:border-arc/50"
          }`}
        >
          {/* File upload menu */}
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            title="Upload files"
            aria-label="Upload files"
            aria-expanded={menuOpen}
            className={`mb-0.5 rounded-xl p-2.5 transition ${
              menuOpen
                ? "bg-arc/15 text-arc-bright"
                : "text-ink-400 hover:bg-edge/50 hover:text-arc-bright"
            }`}
          >
            <span className="block text-lg leading-none">＋</span>
          </button>

          {showWaveform ? (
            <div
              className="flex h-[42px] flex-1 items-center justify-center gap-[3px] px-2"
              aria-hidden="true"
            >
              {bars.map((lvl, i) => {
                const vary =
                  0.55 + 0.45 * Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1)
                const bold = lvl > 0.35
                return (
                  <span
                    key={i}
                    className={`rounded-full transition-all duration-100 ${
                      bold
                        ? research
                          ? "bg-emerald-200"
                          : "bg-sky-200"
                        : research
                          ? "bg-emerald-300/70"
                          : "bg-sky-300/70"
                    }`}
                    style={{
                      height: 3 + Math.round(lvl * 20 * vary),
                      width: bold ? 4 : 3,
                      opacity: 0.35 + lvl * 0.65,
                    }}
                  />
                )
              })}
            </div>
          ) : (
            <textarea
              ref={textareaRef}
              rows={1}
              value={value}
              onChange={(e) => {
                setValue(e.target.value)
                e.target.style.height = "auto"
                e.target.style.height = Math.min(e.target.scrollHeight, 180) + "px"
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault()
                  submit()
                }
              }}
              placeholder={placeholder}
              className="max-h-[180px] flex-1 resize-none bg-transparent px-2 py-2 text-sm text-ink-200 placeholder:text-ink-600 focus:outline-none"
            />
          )}

          {showWaveform ? (
            <button
              type="button"
              onClick={() => sendCurrentUtterance()}
              disabled={micBusy || micState === "transcribing"}
              aria-label="Send voice message"
              title="Send what you said"
              className="mb-0.5 flex shrink-0 items-center justify-center rounded-full border border-edge bg-panel p-3 text-white transition hover:border-arc/50 disabled:cursor-wait disabled:opacity-50"
            >
              <span
                className="block h-3 w-3 rounded-[2px] bg-white/90"
                aria-hidden="true"
              />
            </button>
          ) : (
            <>
          {/* Microphone — tap once to keep listening; tap again (or say
              "stop") to turn off. Active state is light blue, never red. */}
          <button
            type="button"
            onClick={() => void toggleMic()}
            disabled={micBusy}
            aria-pressed={micActive}
            title={
              micState === "requesting"
                ? "Waiting for microphone permission…"
                : listening
                  ? "Listening on — tap to finish (or say “stop” to end voice)"
                  : micState === "transcribing"
                    ? "Transcribing…"
                    : "Turn on mic — speak, then tap to finish"
            }
            aria-label={
              listening
                ? "Finish voice recording"
                : micState === "transcribing"
                  ? "Transcribing voice input"
                  : "Turn on microphone listening"
            }
            className={`mb-0.5 flex items-center gap-1.5 rounded-xl p-2.5 transition ${
              micActive
                ? research
                  ? "bg-emerald-400/25 text-emerald-200 shadow-[0_0_18px_rgba(52,211,129,0.40)] ring-1 ring-emerald-300/50 animate-pulse-soft"
                  : "bg-sky-400/25 text-sky-200 shadow-[0_0_18px_rgba(56,189,248,0.45)] ring-1 ring-sky-300/50 animate-pulse-soft"
                : micBusy
                  ? "cursor-wait text-sky-300"
                  : "text-ink-400 hover:bg-edge/50 hover:text-sky-300"
            }`}
          >
            {micState === "requesting" ? (
              <span className="text-sm leading-none">…</span>
            ) : (
              <>
                <svg
                  viewBox="0 0 24 24"
                  className="h-5 w-5 shrink-0"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="9" y="2" width="6" height="12" rx="3" />
                  <path d="M5 10a7 7 0 0 0 14 0" />
                  <path d="M12 19v3" />
                </svg>
                {micActive && (
                  <span className="flex items-end gap-[3px]" aria-hidden="true">
                    <span
                      className="w-1 rounded-sm bg-sky-300 animate-pulse-soft"
                      style={{ height: 8 }}
                    />
                    <span
                      className="w-1 rounded-sm bg-sky-300 animate-pulse-soft"
                      style={{ height: 14, animationDelay: "0.15s" }}
                    />
                    <span
                      className="w-1 rounded-sm bg-sky-300 animate-pulse-soft"
                      style={{ height: 10, animationDelay: "0.3s" }}
                    />
                  </span>
                )}
              </>
            )}
          </button>

          {/* Send */}
          <button
            type="button"
            onClick={submit}
            disabled={!value.trim()}
            className="mb-0.5 rounded-xl bg-arc px-3.5 py-2 text-xs font-semibold text-void shadow-glow transition hover:bg-arc-bright disabled:cursor-not-allowed disabled:bg-edge disabled:text-ink-600 disabled:shadow-none"
          >
            {busy ? "…" : "Send"}
          </button>
            </>
          )}
        </div>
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

      {uploadError && (
        <div className="mt-2 flex items-start justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
          <span>⚠ {uploadError}</span>
          <button
            type="button"
            onClick={onDismissUploadError}
            className="shrink-0 text-amber-200/70 transition hover:text-amber-100"
            aria-label="Dismiss upload error"
          >
            ✕
          </button>
        </div>
      )}

    </div>
  )
}
