# 🚀 JARVIS — Your Personal AI Assistant
 personalised, with voice — built as a web app.

**Live:** https://jarvis-nu-three-97.vercel.app

---

## Phase 4 — Voice OS (current) ✅

JARVIS is now a **voice-first, Linux-style interface**: use the **＋** menu in
the chat bar to upload documents or open the knowledge base, the **☰** sidebar
for About, theme, settings, history and confirmed sign-out, or simply *tell*
JARVIS what to do — it speaks every reply. A fresh chat opens on the enlarged
voice interface only; after the first message the desktop view splits 50/50
between chat and the bigger voice interface, with the chat bar centered across
both.

| Voice command | What JARVIS does |
| --- | --- |
| “choose files” / “upload the documents” / “give you my files” | Opens the native file picker **for you**, then reads back what it learned |
| “show history” / “open chat history” / “show me our chat sessions” | Opens the sidebar and **speaks** your conversation list |
| “show my knowledge base” / “what files did i upload” | Opens the library and lists your documents |
| “stop” / “quit” / “end” / “break” / “cancel that” | Halts speech **and** generation mid-reply |
| “voice off” / “mute” / “be quiet” | JARVIS goes silent (still listens) |
| “voice on” / “unmute” / “talk to me” | JARVIS starts speaking again |
| “clear the chat” / “start over” | Fresh session |
| Anything else | Full conversation with documents + live web research |

| Capability | Status |
| --- | --- |
| Sentence-by-sentence speech — JARVIS talks **while** it answers | ✅ |
| All 46 command phrases unit-tested | ✅ |
| Document uploads — PDF · DOCX · PPTX · TXT · MD · CSV · JSON (＋ menu or voice) | ✅ |
| Upload limits — max 10 files / 4 MB per batch (split larger folders) | ✅ |
| Private knowledge base (IndexedDB, excerpts-only egress) | ✅ |
| Live web research with clickable citations | ✅ |
| Conversation history — searchable, pinnable, private, per-browser | ✅ |
| Settings — assistant language, voice selection, output volume | ✅ |
| Themes — Dark, Light + animated Aurora / Neon / Matrix backdrops (sidebar Theme button) | ✅ |
| About JARVIS panel — usage guide, uploads, voice, limits, themes and founder SHAIK ZEESAHN (2026) | ✅ |
| Voice-only landing screen → 50/50 chat + bigger voice interface split after first message | ✅ |
| Chat bar centered across the combined chat + voice view | ✅ |
| Sidebar bottom controls (About, Theme, Sign out with confirmation, Settings) | ✅ |

**Roadmap:** Phase 5 — Supabase accounts, cloud sync, deploy to jarvis.adreesumer.com, mobile + desktop.

---

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000

### AI engine — local Ollama by default

JARVIS answers with a **real model running on your machine** through
[Ollama](https://ollama.com). There is no Demo Mode and no canned replies.

```bash
# once
ollama pull llama3.2
ollama serve          # or just launch the Ollama app

npm run dev
```

`lib/ai.ts` connects to `http://127.0.0.1:11434` and streams the answer into
`/api/chat`, exactly like the OpenAI path — no API key, no billing and no
internet needed for inference.

| Variable | Default | Purpose |
| --- | --- | --- |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` | where Ollama listens |
| `OLLAMA_MODEL` | `llama3.2` | model tag to use |
| `JARVIS_AI_PROVIDER` | `auto` | `ollama`, `openai`, or `auto` |
| `OPENAI_API_KEY` | — | optional cloud fallback in `auto` mode |
| `OPENAI_MODEL` | `gpt-4o-mini` | cloud model |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | any OpenAI-compatible endpoint (Groq, OpenRouter, Gemini…) |

The top bar shows **LOCAL AI** or **AI ONLINE** when an engine is answering.
If the engine is down, the reply says so and the status turns red
**AI OFFLINE** — JARVIS never fakes an answer. Keys stay **server-side only**
and are never sent to the browser.

> **Deploying to Vercel?** Ollama only runs on your own computer, so a hosted
> server cannot reach it. Set `JARVIS_AI_PROVIDER=openai` with `OPENAI_API_KEY`
> in the Vercel project, or the hosted chat will correctly report AI OFFLINE.
> Any OpenAI-compatible provider works: set `OPENAI_BASE_URL` and
> `OPENAI_MODEL` alongside the key — no code changes needed.

---

## Phase 5 — Secure account system (current) ✅

Every launch of JARVIS opens on a **full Linux-style terminal** with a
fastfetch-style star-reactor logo for JARVIS. The terminal is driven by
commands, just like a shell.

| Screen | When | What it does |
| --- | --- | --- |
| **Account gate** | No session (first time / signed out / after wipe) | Run `create acc <username> password <password> gmail <you@gmail.com>` to create an account, or `login <username\|gmail> password <password>` to sign in. `help` lists every command. |
| **Lock terminal** | Account known on this device — every fresh open | `Welcome back to JARVIS` → `you@jarvis:~$ Enter your Jarvis password:` (masked). Only the **exact password** is needed. |

**Correct password** → `Authentication successful.` / `Initializing JARVIS...` → dashboard.
**Wrong password** → `Access denied. Incorrect password.` → retry (never reveals the real one).
Passwords can contain letters, numbers, spaces and any symbols — matched exactly
(case-sensitive) and never trimmed.

### Security model

- Passwords: **PBKDF2-SHA256, 150k iterations, random salt** — never plain text
- Sessions: **HMAC-signed HttpOnly cookie** (7 days, `AUTH_SECRET`) — token never readable by frontend JS
- Passwords are **never** stored in localStorage, sessionStorage, or env vars
- `/api/auth/unlock` re-verifies the password against the stored hash on every open
- All chat/memory endpoints return **401** without a valid session
- Sign out: say **“log out”** or open the **☰** sidebar and press **Sign out**, then confirm in the dialog (also wipes local user data; device settings and theme are kept)

### Fresh reset / wipe all users

To remove every account, conversation memory and throttle record from the
private Blob store:

```bash
npm run purge-users
```

This release also runs a one-time browser clean slate that clears old local
history, knowledge base and account hints so everyone can register fresh.

### Per-user conversation memory (server-side)

Conversations sync to the private Blob store (`users/mem_<username>.json`),
so your chats follow **your account** across sessions — restored automatically
after every unlock. Size-capped, oldest trimmed first.

### Voice commands (added)

| Voice command | What JARVIS does |
| --- | --- |
| “log out” / “sign out” / “end my session” | Signs out and returns to the lock gate |

---

## How it fits together

```
app/page.tsx              Voice OS: command routing, streaming speech, picker flow
app/api/auth/*            register · login · unlock · switch · email-login · forgot-password · reset-password · me · logout (server-verified)
app/api/memory/route.ts   Per-user conversation memory (Blob, private)
app/api/chat/route.ts     The brain: knowledge + research → Ollama/OpenAI stream
app/api/transcribe/route.ts Voice clip → text (Gemini audio or OpenAI-compatible Whisper)
lib/ai.ts                 Local engine connection: Ollama status, model, NDJSON → text
app/api/parse/route.ts    File → text extraction (PDF via unpdf, DOCX via mammoth, PPTX via fflate)
components/               Sidebar · ChatView · MessageInput · KnowledgePanel · SettingsPanel · AboutPanel · CommandCard
lib/commands.ts           Voice commands — stop, quit, files, history, library, clear, mute
lib/settings.ts           Assistant language, TTS voice and volume preferences
lib/theme.ts              Theme list, persistence and animated-backdrop application
lib/uploadLimits.ts       Shared upload limits (10 files / 4 MB per batch)
lib/chunk.ts              Chunking + Unicode-friendly keyword retrieval (browser-side, privacy-first)
lib/db.ts                 Knowledge base storage — IndexedDB, device-local only
lib/search.ts             Live web search: Tavily (optional) → Google News → Wikipedia
lib/speech.ts             TTS with sentence-streaming (Web Speech synthesis)
lib/recorder.ts           Mic recording → 16 kHz mono WAV for transcription
lib/store.ts              Conversation persistence (localStorage → Supabase later)
```

### How personal intelligence works (Phase 3)

1. You upload a file (or save a note) → text is extracted **in your browser's library**
2. When you ask a question, the library is searched **client-side**
3. Only the top excerpts (≤4) travel with your question — never whole files
4. JARVIS answers personally, citing your documents by name

### Research providers (Phase 2)

| Provider | Cost | Needs key | Best for |
| --- | --- | --- | --- |
| Tavily | free tier | `TAVILY_API_KEY` | broadest web coverage |
| Google News RSS | free | no | current events, recency |
| Wikipedia API | free | no | topics, people, technology |

Without a key, JARVIS automatically uses the free providers — citations work in Demo Mode too. Add Tavily later for deeper web coverage.

### Upgrading the brain

| Want | Change |
| --- | --- |
| Bigger local model | `OLLAMA_MODEL=llama3.1:8b` in `.env.local` (then `ollama pull llama3.1:8b`) |
| Cloud model instead | `JARVIS_AI_PROVIDER=openai` + `OPENAI_API_KEY`, `OPENAI_MODEL=gpt-4o` |
| Deeper web search | Add `TAVILY_API_KEY` in `.env.local` |
| Document answers (Phase 3) | Retrieve matching chunks, prepend to the prompt |

---

## Voice notes

- Voice **output** uses the free built-in Web Speech synthesis API — no API cost.
- Open **☰ → Settings** to choose the assistant **language**, a specific **voice**, and **volume**.
- Pick a **Theme** directly in the sidebar: Dark, Light, or animated Aurora, Neon and Matrix backdrops.
- Voice **input** records with `MediaRecorder` (Chrome / Edge / Firefox / Safari) and transcribes through `/api/transcribe` using the configured AI provider (Gemini audio or OpenAI-compatible Whisper).
- Allow microphone permission when the browser asks; tap 🎤 to start and ⏹ to finish and send.
- Toggle speech output with **🔊** in the top bar, or stop any speech by using "stop".

---

## Contributing

Contributions are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md) for setup,
environment variables and PR guidelines.

## License

[MIT](LICENSE) © 2026 Shaik Zeeshan
