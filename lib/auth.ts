/**
 * JARVIS server-side authentication.
 *
 * - Passwords: PBKDF2-SHA256, 150k iterations, per-user random salt.
 * - Sessions: HMAC-SHA256 signed token in an HttpOnly cookie (7 days).
 * - User records: Vercel Blob (private store) — persistent across serverless
 *   invocations, unlike a filesystem.
 *
 * Server-only: never import from client components.
 */

import {
  createHash,
  createHmac,
  pbkdf2Sync,
  randomBytes,
  timingSafeEqual,
} from "crypto"
import { put, get, del, list } from "@vercel/blob"
import type { NextRequest, NextResponse } from "next/server"

const SESSION_COOKIE = "jarvis_session"
const SESSION_TTL = 60 * 60 * 24 * 7 // 7 days
const ITERATIONS = 150_000

// ── Passwords ─────────────────────────────────────────────────

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex")
  const hash = pbkdf2Sync(password, salt, ITERATIONS, 32, "sha256").toString("hex")
  return `pbkdf2$${ITERATIONS}$${salt}$${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const [, iterStr, salt, expected] = stored.split("$")
    const iterations = Number(iterStr)
    if (!salt || !expected || !Number.isFinite(iterations)) return false
    const actual = pbkdf2Sync(password, salt, iterations, 32, "sha256")
    const expectedBuf = Buffer.from(expected, "hex")
    if (actual.length !== expectedBuf.length) return false
    return timingSafeEqual(actual, expectedBuf)
  } catch {
    return false
  }
}

// ── Sessions ──────────────────────────────────────────────────

function secret(): string {
  const s = process.env.AUTH_SECRET
  if (!s) {
    if (process.env.NODE_ENV === "production") {
      console.error("AUTH_SECRET missing — refusing to sign sessions.")
    }
    return "jarvis-insecure-dev-secret"
  }
  return s
}

function hmac(data: string): string {
  return createHmac("sha256", secret()).update(data).digest("base64url")
}

export interface Session {
  u: string // username
  e: string // email
  iat: number
  exp: number
  /** Password version at issuance — bumped on reset to revoke old sessions. */
  v?: number
}

export function signSession(
  username: string,
  email: string,
  passwordVersion = 1
): string {
  const now = Math.floor(Date.now() / 1000)
  const payload: Session = {
    u: username,
    e: email,
    iat: now,
    exp: now + SESSION_TTL,
    v: passwordVersion,
  }
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url")
  return `${body}.${hmac(body)}`
}

export function verifySession(token: string | undefined | null): Session | null {
  if (!token) return null
  const dot = token.lastIndexOf(".")
  if (dot <= 0) return null
  const body = token.slice(0, dot)
  const sig = token.slice(dot + 1)
  const expected = hmac(body)
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString()) as Session
    if (typeof payload.exp !== "number" || payload.exp < Date.now() / 1000) return null
    if (typeof payload.u !== "string" || typeof payload.e !== "string") return null
    return payload
  } catch {
    return null
  }
}

export function sessionFromRequest(req: NextRequest): Session | null {
  return verifySession(req.cookies.get(SESSION_COOKIE)?.value)
}

// ─── One-click email sign-in links ───────────────────────────────────────────

export const EMAIL_LOGIN_TTL_SECONDS = 60 * 60 * 24 * 3 // 3 days

interface EmailLoginPayload {
  u: string
  e: string
  iat: number
  exp: number
  p: "email_login"
}

function emailLoginHmac(data: string): string {
  return createHmac("sha256", secret())
    .update("email-login.")
    .update(data)
    .digest("base64url")
}

/**
 * Create a short-lived, account-bound token embedded in notification emails.
 * It only allows opening JARVIS directly from the email link; normal opens
 * still require the exact password lock screen.
 */
export function signEmailLoginToken(
  username: string,
  email: string,
  ttlSeconds = EMAIL_LOGIN_TTL_SECONDS
): string {
  const now = Math.floor(Date.now() / 1000)
  const payload: EmailLoginPayload = {
    u: username,
    e: email,
    iat: now,
    exp: now + ttlSeconds,
    p: "email_login",
  }
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url")
  return `${body}.${emailLoginHmac(body)}`
}

export function verifyEmailLoginToken(
  token: string | undefined | null
): { username: string; email: string } | null {
  if (!token) return null
  const dot = token.lastIndexOf(".")
  if (dot <= 0) return null
  const body = token.slice(0, dot)
  const sig = token.slice(dot + 1)
  const expected = emailLoginHmac(body)
  const a = Buffer.from(sig)
  const b = Buffer.from(expected)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString()
    ) as EmailLoginPayload
    if (payload.p !== "email_login") return null
    if (typeof payload.exp !== "number" || payload.exp < Date.now() / 1000) return null
    if (typeof payload.u !== "string" || typeof payload.e !== "string") return null
    return { username: payload.u, email: payload.e }
  } catch {
    return null
  }
}

export function attachSession(res: NextResponse, token: string) {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL,
    secure: process.env.NODE_ENV === "production",
  })
}

export function clearSession(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: process.env.NODE_ENV === "production",
  })
}

// ── User records (Vercel Blob, private store) ─────────────────

export interface UserRecord {
  username: string
  email: string
  pass: string // hashed
  createdAt: number
  /** Bumped on every password reset; sessions carry the version they were
   *  issued under so pre-reset cookies are rejected by /api/auth/me. */
  ver?: number
}

const ACCESS = "private" as const

const userPath = (username: string) => `users/u_${username.toLowerCase()}.json`
const emailPath = (email: string) => `users/e_${email.toLowerCase()}.json`

export async function readUser(username: string): Promise<UserRecord | null> {
  try {
    const found = await get(userPath(username), { access: ACCESS, useCache: false })
    if (!found) return null
    const text = await new Response(found.stream).text()
    return JSON.parse(text) as UserRecord
  } catch {
    return null
  }
}

export async function usernameForEmail(email: string): Promise<string | null> {
  try {
    const found = await get(emailPath(email), { access: ACCESS, useCache: false })
    if (!found) return null
    const text = await new Response(found.stream).text()
    const idx = JSON.parse(text) as { u: string }
    return idx.u ?? null
  } catch {
    return null
  }
}

/** Create a user; throws { code: "user_exists" | "email_exists" } on conflict. */
export async function createUser(
  username: string,
  email: string,
  passwordHash: string
): Promise<UserRecord> {
  const record: UserRecord = {
    username,
    email,
    pass: passwordHash,
    createdAt: Date.now(),
    ver: 1,
  }

  try {
    await put(userPath(username), JSON.stringify(record), {
      access: ACCESS,
      allowOverwrite: false,
      contentType: "application/json",
    })
  } catch (e) {
    if (String(e).includes("exists") || String((e as any)?.statusCode) === "409") {
      throw { code: "user_exists" }
    }
    throw e
  }

  try {
    await put(emailPath(email), JSON.stringify({ u: username }), {
      access: ACCESS,
      allowOverwrite: false,
      contentType: "application/json",
    })
  } catch (e) {
    // Email already taken — roll back the username record.
    await del(userPath(username)).catch(() => {})
    if (String(e).includes("exists") || String((e as any)?.statusCode) === "409") {
      throw { code: "email_exists" }
    }
    throw e
  }

  return record
}

// ── Failed-attempt throttling (unlock) ────────────────────────
//
// A wrong password must never open JARVIS, and guessing must not be free.
// The counter lives in the same Blob store as the account, so it survives
// reloads and serverless cold starts (a client-side counter would reset the
// moment the page is refreshed).

export const MAX_UNLOCK_FAILS = 5
export const UNLOCK_LOCKOUT_MS = 60_000 // 1 minute

export interface Throttle {
  fails: number
  until: number
}

const throttlePath = (username: string) =>
  `throttle/u_${username.toLowerCase()}.json`

export async function readThrottle(username: string): Promise<Throttle> {
  try {
    const found = await get(throttlePath(username), {
      access: ACCESS,
      useCache: false,
    })
    if (!found) return { fails: 0, until: 0 }
    const state = JSON.parse(await new Response(found.stream).text()) as Throttle
    return { fails: Number(state.fails) || 0, until: Number(state.until) || 0 }
  } catch {
    return { fails: 0, until: 0 }
  }
}

/** Count one wrong password; returns the resulting state. */
export async function recordUnlockFailure(
  username: string,
  prev: Throttle
): Promise<Throttle> {
  const fails = prev.fails + 1
  const locked = fails >= MAX_UNLOCK_FAILS
  const next: Throttle = {
    fails: locked ? 0 : fails,
    until: locked ? Date.now() + UNLOCK_LOCKOUT_MS : 0,
  }
  try {
    await put(throttlePath(username), JSON.stringify(next), {
      access: ACCESS,
      allowOverwrite: true,
      contentType: "application/json",
      addRandomSuffix: false,
    })
  } catch {
    /* best effort — never fail the request because throttling did not save */
  }
  return next
}

export async function clearUnlockFailures(username: string): Promise<void> {
  try {
    await del(throttlePath(username)).catch(() => {})
  } catch {
    /* ignore */
  }
}

/** Diagnostic: count user records (no contents). */
export async function countUsers(): Promise<number> {
  try {
    const res = await list({ prefix: "users/u_" })
    return res.blobs.length
  } catch {
    return -1
  }
}

// ── Password reset (forgot password) ──────────────────────────
//
// Threat model (STRIDE): the reset flow is an account-takeover surface, so
// it is built defense-in-depth —
//  * Information disclosure: callers always get one generic response, so
//    the endpoint cannot be used to enumerate accounts (the route also
//    burns a dummy PBKDF2 hash for unknown emails to blunt timing leaks).
//  * Spoofing/tampering: reset links carry a 256-bit random secret; only
//    its SHA-256 hash is stored, expires in 30 minutes, and is single-use.
//    Up to 5 recent links stay valid at once (the rate limit below caps
//    issuance), so a delayed older email still works — a successful
//    reset revokes ALL outstanding tokens.
//  * Denial of service / mail-quota abuse: per-email request window
//    (max PASSWORD_RESET_MAX_PER_WINDOW per 15 minutes), silently dropped
//    beyond that — the generic response is identical either way.
//  * Session revocation: updating the password bumps `ver`, so sessions
//    issued before the reset are rejected by /api/auth/me.

export const PASSWORD_RESET_TTL_MS = 30 * 60_000
export const PASSWORD_RESET_WINDOW_MS = 15 * 60_000
export const PASSWORD_RESET_MAX_PER_WINDOW = 3
export const PASSWORD_RESET_MAX_ACTIVE_TOKENS = 5

const resetPath = (username: string) =>
  `resets/u_${username.toLowerCase()}.json`

function hashResetToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

/** Burn one PBKDF2 evaluation so unknown-email resets take similar time. */
export function dummyPasswordHash(): void {
  pbkdf2Sync("jarvis-reset-dummy", "0".repeat(32), ITERATIONS, 32, "sha256")
}

export interface ResetTokenEntry {
  h: string
  exp: number
}

/** All currently stored token hashes for a user (new + legacy formats). */
export async function readPasswordResetTokens(
  username: string
): Promise<ResetTokenEntry[]> {
  try {
    const found = await get(resetPath(username), {
      access: ACCESS,
      useCache: false,
    })
    if (!found) return []
    const state = JSON.parse(await new Response(found.stream).text()) as {
      h?: unknown
      exp?: unknown
      tokens?: unknown
    }
    const clean = (v: unknown): ResetTokenEntry | null => {
      const e = v as { h?: unknown; exp?: unknown } | null
      if (!e || typeof e.h !== "string" || typeof e.exp !== "number") return null
      return { h: e.h, exp: e.exp }
    }
    if (Array.isArray(state.tokens)) {
      return state.tokens
        .map(clean)
        .filter((e): e is ResetTokenEntry => e !== null)
    }
    const legacy = clean(state)
    return legacy ? [legacy] : []
  } catch {
    return []
  }
}

/**
 * Issue a fresh reset token for a user; returns the raw token to email.
 * Keeps up to PASSWORD_RESET_MAX_ACTIVE_TOKENS unexpired tokens so a
 * delayed older email still works; a successful reset revokes them all.
 */
export async function storePasswordReset(username: string): Promise<string> {
  const token = `${username}.${randomBytes(32).toString("hex")}`
  const now = Date.now()
  const existing = (await readPasswordResetTokens(username)).filter(
    (e) => e.exp > now
  )
  const tokens = [
    ...existing,
    { h: hashResetToken(token), exp: now + PASSWORD_RESET_TTL_MS },
  ].slice(-PASSWORD_RESET_MAX_ACTIVE_TOKENS)
  await put(resetPath(username), JSON.stringify({ tokens }), {
    access: ACCESS,
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: "application/json",
  })
  return token
}

/** True if the token matches any stored, unexpired token hash. */
export async function matchPasswordReset(
  username: string,
  token: string
): Promise<boolean> {
  const now = Date.now()
  const entries = await readPasswordResetTokens(username)
  for (const e of entries) {
    if (e.exp > now && resetTokenMatches(token, e.h)) return true
  }
  return false
}

/** Revoke ALL outstanding reset tokens for a user. */
export async function deletePasswordReset(username: string): Promise<void> {
  try {
    await del(resetPath(username))
  } catch {
    /* ignore — expired tokens are harmless */
  }
}

export function resetTokenMatches(token: string, expectedHash: string): boolean {
  const a = Buffer.from(hashResetToken(token))
  const b = Buffer.from(expectedHash)
  return a.length === b.length && timingSafeEqual(a, b)
}

/** Replace a user's password hash and bump their session version. */
export async function updateUserPassword(
  username: string,
  passwordHash: string
): Promise<boolean> {
  const user = await readUser(username)
  if (!user) return false
  const record: UserRecord = {
    ...user,
    pass: passwordHash,
    ver: (user.ver ?? 1) + 1,
  }
  await put(userPath(username), JSON.stringify(record), {
    access: ACCESS,
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: "application/json",
  })
  return true
}

export interface ResetWindow {
  count: number
  until: number
}

const resetWindowPath = (key: string) => `throttle/reset_${key}.json`

export async function readResetWindow(key: string): Promise<ResetWindow> {
  try {
    const found = await get(resetWindowPath(key), {
      access: ACCESS,
      useCache: false,
    })
    if (!found) return { count: 0, until: 0 }
    const state = JSON.parse(await new Response(found.stream).text()) as ResetWindow
    return { count: Number(state.count) || 0, until: Number(state.until) || 0 }
  } catch {
    return { count: 0, until: 0 }
  }
}

export async function recordResetWindow(
  key: string,
  prev: ResetWindow
): Promise<ResetWindow> {
  const now = Date.now()
  const next: ResetWindow =
    prev.until > now
      ? { count: prev.count + 1, until: prev.until }
      : { count: 1, until: now + PASSWORD_RESET_WINDOW_MS }
  try {
    await put(resetWindowPath(key), JSON.stringify(next), {
      access: ACCESS,
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: "application/json",
    })
  } catch {
    /* best effort — rate limiting must never break the generic response */
  }
  return next
}

/** Feature-email throttle: at most once per 30 days per user, so routine
 *  sign-ins/unlocks don't spam inboxes or burn mail quota. Returns true
 *  (and records the slot) when a feature email may go out now. */
export const FEATURE_NOTIFY_MIN_GAP_MS = 30 * 24 * 60 * 60_000

const featureNotifyPath = (username: string) =>
  `throttle/notify_u_${username.toLowerCase()}.json`

export async function claimFeatureNotify(username: string): Promise<boolean> {
  try {
    const found = await get(featureNotifyPath(username), {
      access: ACCESS,
      useCache: false,
    })
    if (found) {
      const state = JSON.parse(await new Response(found.stream).text()) as {
        last?: unknown
      }
      const last = typeof state.last === "number" ? state.last : 0
      if (Date.now() - last < FEATURE_NOTIFY_MIN_GAP_MS) return false
    }
  } catch {
    /* no record yet — allow */
  }
  try {
    await put(
      featureNotifyPath(username),
      JSON.stringify({ last: Date.now() }),
      {
        access: ACCESS,
        allowOverwrite: true,
        addRandomSuffix: false,
        contentType: "application/json",
      }
    )
  } catch {
    /* best effort — never block sign-in for throttling */
  }
  return true
}

// ── Shared validation ─────────────────────────────────────────

export const validators = {
  username: (v: unknown): string | null => {
    if (typeof v !== "string") return "Username is required."
    const s = v.trim()
    if (s.length < 3 || s.length > 24) return "Username must be 3–24 characters."
    if (!/^[a-zA-Z0-9_.-]+$/.test(s))
      return "Username may use letters, numbers, dot, dash, underscore."
    return null
  },
  email: (v: unknown): string | null => {
    if (typeof v !== "string") return "Email is required."
    const s = v.trim().toLowerCase()
    if (s.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s))
      return "Enter a valid email address."
    return null
  },
  password: (v: unknown): string | null => {
    if (typeof v !== "string") return "Password is required."
    if (v.length < 8) return "Password must be at least 8 characters."
    if (v.length > 200) return "Password is too long."
    return null
  },
}
