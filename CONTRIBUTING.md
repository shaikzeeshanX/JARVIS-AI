# Contributing to JARVIS

Thanks for helping improve JARVIS! Bug reports, features, docs and fixes are
all welcome. This guide gets you from clone to a running dev server in a few
minutes.

## Ways to contribute

- **Bugs** — open an issue with the bug-report template (steps to reproduce,
  expected vs actual, browser/device). **Never paste API keys, tokens or
  screenshots showing secrets into issues.**
- **Features** — open an issue first when the change is large, so we can
  agree on the approach before you build it.
- **Docs** — README / CONTRIBUTING fixes are quick wins.
- **Security problems** — please do **not** open a public issue with exploit
  details. Contact the maintainer privately via their GitHub profile instead.

## Setup

Requirements: **Node.js 18.17+** and npm. For AI replies locally you can use
[Ollama](https://ollama.com) (no API key needed) — see the README's
"AI engine" section.

```bash
git clone https://github.com/shaikzeeshanX/JARVIS-AI.git
cd JARVIS-AI
npm install
cp .env.example .env.local   # then fill in your own values
npm run dev                  # http://localhost:3000
```

### Environment variables

`.env.local` is git-ignored — **never commit it** (see `.gitignore`).
Copy `.env.example` and fill in what you need:

| Variable | Required for | Notes |
| --- | --- | --- |
| `AUTH_SECRET` | login/accounts | Long random string you generate |
| `BLOB_READ_WRITE_TOKEN` | accounts, memory, reset tokens | Vercel Blob private store token |
| `JARVIS_AI_PROVIDER` | chat | `auto` (default), `ollama` or `openai` |
| `OPENAI_API_KEY` / `OPENAI_MODEL` / `OPENAI_BASE_URL` | cloud AI | Hosted/Vercel deployments |
| `OLLAMA_BASE_URL` / `OLLAMA_MODEL` | local AI | Defaults work for a local Ollama |
| `MAIL_PROVIDER=brevo` + `BREVO_API_KEY` + `MAIL_FROM_EMAIL` | password-reset emails | Brevo **API v3** key (`xkeysib-…`), not the SMTP relay key; sender must be verified in Brevo |
| `TAVILY_API_KEY` | web research | Optional — free fallbacks work without it |

All secrets stay **server-side only**. Never read env secrets in client
components or send them to the browser.

## Before you open a PR

1. `npm run build` must pass with no type errors.
2. Test your change in the browser (`npm run dev`) — for auth changes, test
   register → login → lock/unlock and, if touched, the password-reset flow.
3. Keep PRs focused: one feature/fix per PR is much easier to review.
4. Update docs when behavior changes (README, `.env.example`).

## Workflow

1. Fork the repo and branch from `master`:
   `git checkout -b your-change-name`
2. Make your change, matching the existing code style (TypeScript, App
   Router route handlers in `app/api/*`, shared logic in `lib/*`, UI in
   `components/*`).
3. Commit with a short, plain-English message describing the outcome, e.g.
   `Fix mic staying on after stop command`.
4. Push your branch and open a pull request against `master`, filling in
   the PR template (summary + how you tested).

## Code map (short version)

See **"How it fits together"** in the [README](README.md) for the full map.
The essentials:

- `app/page.tsx` — main shell: auth state machine, chat, voice
- `app/api/auth/*` — register, login, unlock, switch, email-login,
  forgot/reset password, me, logout
- `app/api/chat/route.ts` — AI answers (docs + research), error-safe replies
- `lib/auth.ts` — password hashing, sessions, reset tokens (Blob-backed)
- `lib/mail.ts` — email providers (Brevo/Resend/SMTP)
- `components/LoginTerminal.tsx` — the full-screen account terminal
- `lib/speech.ts`, `lib/recorder.ts`, `lib/commands.ts` — voice in/out
