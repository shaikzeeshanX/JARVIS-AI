import type { NextRequest } from "next/server"
import { sessionFromRequest } from "@/lib/auth"
import { LANGUAGES, languageByCode } from "@/lib/settings"

/**
 * POST /api/transcribe — turn a recorded voice clip into text.
 *
 * Body: { audio: "<base64 WAV>", mimeType?: "audio/wav" }
 * Returns: { text: "..." }
 *
 * Uses the same provider configuration as /api/chat. Gemini keys (the
 * generativelanguage.googleapis.com base URL) go through Gemini's native
 * generateContent audio input; OpenAI-compatible providers fall back to their
 * /audio/transcriptions endpoint (Whisper).
 */

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/** Max base64 length (~2.5 MB of 16 kHz mono WAV ≈ 75 seconds). */
const MAX_AUDIO_CHARS = 3_600_000

function cleanEnv(raw: string | undefined): string {
  let value = (raw ?? "").trim()
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1).trim()
  }
  return value
}

function cleanApiKey(raw: string | undefined): string {
  return cleanEnv(raw)
    .replace(/^Bearer\s+/i, "")
    .replace(/[^\x21-\x7E]/g, "")
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  })
}

function providerErrorMessage(data: unknown, status: number): string {
  const d = data as { error?: { message?: string } | string; message?: string } | null
  if (d && typeof d.error === "string") return d.error
  if (d?.error && typeof d.error === "object" && typeof d.error.message === "string") {
    return d.error.message
  }
  if (d && typeof d.message === "string") return d.message
  return `Speech provider rejected the request (HTTP ${status}).`
}

export async function POST(req: NextRequest) {
  if (!sessionFromRequest(req)) {
    return json({ error: "Not authenticated. Log in through the terminal." }, 401)
  }

  let body: { audio?: unknown; mimeType?: unknown; language?: unknown } = {}
  try {
    body = await req.json()
  } catch {
    return json({ error: "Invalid request body." }, 400)
  }

  const languageCode =
    typeof body.language === "string" && LANGUAGES.some((l) => l.code === body.language)
      ? body.language
      : "en"
  const selectedLanguage = languageByCode(languageCode)

  const rawAudio = typeof body.audio === "string" ? body.audio : ""
  const base64 = rawAudio
    .replace(/^data:audio\/[^;,]+;base64,/, "")
    .replace(/\s+/g, "")
  if (!base64) return json({ error: "No audio was provided." }, 400)
  if (base64.length > MAX_AUDIO_CHARS) {
    return json({ error: "That recording is too long. Keep voice messages under one minute." }, 413)
  }
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    return json({ error: "Unsupported audio data." }, 400)
  }

  const mimeInput = typeof body.mimeType === "string" ? body.mimeType.trim().toLowerCase() : ""
  const mimeType = /^audio\/[a-z0-9.+-]+$/.test(mimeInput) ? mimeInput : "audio/wav"

  const apiKey = cleanApiKey(process.env.OPENAI_API_KEY)
  if (!apiKey) {
    console.error("Transcribe unavailable: no provider key configured (server-side)")
    return json({ error: "Voice input isn't available right now — please type your message instead." }, 503)
  }

  const base = cleanEnv(process.env.OPENAI_BASE_URL)
    .replace(/\s+/g, "")
    .replace(/\/+$/, "")
  const model = cleanEnv(process.env.OPENAI_MODEL) || "gemini-3.5-flash-lite"
  const isGemini = /generativelanguage\.googleapis\.com/i.test(base)

  try {
    if (isGemini) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent`
      const upstream = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { inline_data: { mime_type: mimeType, data: base64 } },
                {
                  text:
                    "Transcribe the speech in this audio exactly as spoken. " +
                    `The speaker may be giving a short command or message to a personal assistant, likely in ${selectedLanguage.english}. ` +
                    "Transcribe in the language actually spoken and preserve the speaker's words. " +
                    "Return ONLY the spoken words as plain text — no quotes, labels, commentary or extra punctuation.",
                },
              ],
            },
          ],
          generationConfig: { temperature: 0, maxOutputTokens: 512 },
        }),
      })

      const data = (await upstream.json().catch(() => null)) as
        | {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string; thought?: boolean }> }
            }>
            error?: { message?: string }
          }
        | null

      if (!upstream.ok) {
        console.error("Transcription provider error:", upstream.status, providerErrorMessage(data, upstream.status))
        return json(
          { error: "Sorry, I couldn't transcribe that recording. Please try again." },
          502
        )
      }

      const parts = data?.candidates?.[0]?.content?.parts ?? []
      const text = parts
        .filter((p) => !p.thought && typeof p.text === "string")
        .map((p) => p.text as string)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
        .replace(/^["'“”‘’`]+|["'“”‘’`]+$/g, "")
        .trim()

      if (!text) {
        return json({ error: "I couldn't hear any speech. Please try again and speak clearly." }, 422)
      }
      return json({ text })
    }

    if (!base) {
      console.error("Transcribe unavailable: no provider base URL configured (server-side)")
      return json({ error: "Voice input isn't available right now — please type your message instead." }, 503)
    }

    // OpenAI-compatible providers (OpenAI, Groq, ...): /audio/transcriptions.
    const audioBytes = Buffer.from(base64, "base64")
    const form = new FormData()
    const filename = mimeType.includes("wav") ? "speech.wav" : "speech.webm"
    form.append("file", new Blob([audioBytes], { type: mimeType }), filename)
    form.append("model", cleanEnv(process.env.OPENAI_TRANSCRIBE_MODEL) || "whisper-1")
    form.append("language", languageCode)
    form.append("response_format", "json")

    const upstream = await fetch(`${base}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    })
    const data = (await upstream.json().catch(() => null)) as
      | { text?: string; error?: { message?: string } }
      | null
    if (!upstream.ok) {
      console.error("Transcription provider error:", upstream.status, providerErrorMessage(data, upstream.status))
      return json(
        { error: "Sorry, I couldn't transcribe that recording. Please try again." },
        502
      )
    }
    const text = typeof data?.text === "string" ? data.text.trim() : ""
    if (!text) {
      return json({ error: "I couldn't hear any speech. Please try again and speak clearly." }, 422)
    }
    return json({ text })
  } catch (err) {
    console.error("Transcription request failed:", err)
    return json(
      { error: "Sorry, voice input hit a snag — please try again in a moment." },
      502
    )
  }
}
