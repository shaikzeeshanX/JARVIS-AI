"use client"

/**
 * Microphone recorder helpers.
 *
 * Browsers record in different containers (Chrome/Edge/Firefox: WebM/Ogg,
 * Safari: MP4). We decode the clip locally and hand the server a clean 16 kHz
 * mono WAV, which every major speech model accepts and which stays small
 * enough for a serverless request body.
 */

export function recordingSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof window.MediaRecorder !== "undefined"
  )
}

export function pickRecorderMime(): string {
  if (typeof window === "undefined" || typeof window.MediaRecorder === "undefined") {
    return ""
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/ogg",
    "audio/mp4",
  ]
  return (
    candidates.find((type) => {
      try {
        return window.MediaRecorder.isTypeSupported(type)
      } catch {
        return false
      }
    }) ?? ""
  )
}

export function describeMicError(err: unknown): string {
  const e = err as { name?: string; message?: string } | null
  switch (e?.name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return "Microphone access is blocked. Allow microphone permission for this site in your browser (click the icon in the address bar), then try again."
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "No microphone was found on this device."
    case "NotReadableError":
    case "TrackStartError":
      return "Your microphone is busy in another app or couldn't be opened."
    case "OverconstrainedError":
      return "This microphone can't be used with the current audio settings."
    case "AbortError":
      return "The microphone request was interrupted. Please try again."
    default:
      return e?.message ? `Microphone error: ${e.message}` : "Couldn't start the microphone. Please try again."
  }
}

function decodeAudio(ctx: AudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    let settled = false
    const ok = (buffer: AudioBuffer) => {
      if (settled) return
      settled = true
      resolve(buffer)
    }
    const fail = (err: unknown) => {
      if (settled) return
      settled = true
      reject(err)
    }
    try {
      const maybe = ctx.decodeAudioData(data, ok, fail) as unknown
      if (maybe && typeof (maybe as Promise<AudioBuffer>).then === "function") {
        ;(maybe as Promise<AudioBuffer>).then(ok, fail)
      }
    } catch (err) {
      fail(err)
    }
  })
}

function mixToMono(decoded: AudioBuffer, targetRate: number): Float32Array {
  const channels = Math.max(1, decoded.numberOfChannels)
  const inputRate = decoded.sampleRate
  const ratio = inputRate / targetRate
  const outLength = Math.max(1, Math.ceil(decoded.length / ratio))
  const out = new Float32Array(outLength)
  const data: Float32Array[] = []
  for (let c = 0; c < channels; c++) data.push(decoded.getChannelData(c))
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio
    const i0 = Math.min(decoded.length - 1, Math.floor(pos))
    const i1 = Math.min(decoded.length - 1, i0 + 1)
    const frac = pos - i0
    let sum = 0
    for (let c = 0; c < channels; c++) {
      sum += data[c][i0] * (1 - frac) + data[c][i1] * frac
    }
    out[i] = sum / channels
  }
  return out
}

function encodeWav(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const bytesPerSample = 2
  const dataSize = samples.length * bytesPerSample
  const buffer = new ArrayBuffer(44 + dataSize)
  const view = new DataView(buffer)
  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }

  writeText(0, "RIFF")
  view.setUint32(4, 36 + dataSize, true)
  writeText(8, "WAVE")
  writeText(12, "fmt ")
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // PCM format
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * bytesPerSample, true)
  view.setUint16(32, bytesPerSample, true)
  view.setUint16(34, 16, true) // bits per sample
  writeText(36, "data")
  view.setUint32(40, dataSize, true)

  let offset = 44
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
    offset += bytesPerSample
  }
  return buffer
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ""
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

/**
 * Boost quiet recordings so the transcription model can actually hear them.
 * Laptop/cheap mics often record very low; RMS-normalize loudness toward a
 * typical speech level (capped), never letting peaks clip.
 */
function normalizeLevel(samples: Float32Array): void {
  let sumSq = 0
  let peak = 0
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i]
    sumSq += s * s
    const a = Math.abs(s)
    if (a > peak) peak = a
  }
  if (samples.length === 0 || peak === 0) return
  const rms = Math.sqrt(sumSq / samples.length)
  if (rms === 0) return
  const rmsGain = 0.16 / rms
  const peakGain = 0.95 / peak
  const gain = Math.max(1, Math.min(rmsGain, peakGain, 12))
  if (gain <= 1.001) return
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.max(-1, Math.min(1, samples[i] * gain))
  }
}

/** Decode any recorded clip into a 16 kHz mono WAV and return it as base64. */
export async function blobToWavBase64(blob: Blob): Promise<string> {
  if (typeof window === "undefined") throw new Error("Audio processing is unavailable.")
  const raw = await blob.arrayBuffer()
  const AudioCtor =
    window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtor) throw new Error("This browser can't process microphone audio.")

  const ctx = new AudioCtor()
  let decoded: AudioBuffer
  try {
    decoded = await decodeAudio(ctx, raw.slice(0))
  } finally {
    try {
      await ctx.close()
    } catch {
      /* already closed */
    }
  }

  const targetRate = 16000
  let samples: Float32Array | null = null
  const OfflineCtor =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext

  if (OfflineCtor) {
    try {
      const frames = Math.max(1, Math.ceil(decoded.duration * targetRate))
      const offline = new OfflineCtor(1, frames, targetRate)
      const source = offline.createBufferSource()
      source.buffer = decoded
      source.connect(offline.destination)
      source.start(0)
      const rendered = await offline.startRendering()
      samples = rendered.getChannelData(0)
    } catch {
      samples = null
    }
  }

  if (!samples) samples = mixToMono(decoded, targetRate)
  normalizeLevel(samples)
  return arrayBufferToBase64(encodeWav(samples, targetRate))
}
