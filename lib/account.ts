"use client"

/**
 * Client-side account hints + one-time device cleanup.
 *
 * Only the username/email hint is remembered here — never the password and
 * never the session token (the token lives in an HttpOnly cookie). The hint
 * lets the terminal show the password-only lock screen after the session
 * cookie has expired, while the server still verifies the exact password.
 */

export interface AccountHint {
  username: string
  email?: string
}

const ACCOUNT_KEY = "jarvis.account.v1"
const CONVERSATIONS_KEY = "jarvis.conversations.v1"
const CLEAN_SLATE_KEY = "jarvis.cleanSlate.v3"
const SETTINGS_KEY = "jarvis.settings.v1"
const THEME_KEY = "jarvis.theme.v1"
const KNOWLEDGE_DB = "jarvis-kb"

export function loadAccountHint(): AccountHint | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(ACCOUNT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<AccountHint>
    if (typeof parsed?.username !== "string" || !parsed.username) return null
    return {
      username: parsed.username,
      email: typeof parsed.email === "string" ? parsed.email : undefined,
    }
  } catch {
    return null
  }
}

export function saveAccountHint(user: AccountHint) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(
      ACCOUNT_KEY,
      JSON.stringify({ username: user.username, email: user.email })
    )
  } catch {
    /* storage unavailable — lock screen will fall back to the session cookie */
  }
}

export function clearAccountHint() {
  if (typeof window === "undefined") return
  try {
    window.localStorage.removeItem(ACCOUNT_KEY)
  } catch {
    /* ignore */
  }
}

/** Remove this device's local copy of user data (history + knowledge base). */
export function clearLocalUserData() {
  if (typeof window === "undefined") return
  try {
    window.localStorage.removeItem(CONVERSATIONS_KEY)
    window.localStorage.removeItem(ACCOUNT_KEY)
    // Clear any other legacy jarvis.* keys, but keep the clean-slate marker
    // and the device-level assistant settings and theme.
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const key = window.localStorage.key(i)
      if (
        key &&
        key.startsWith("jarvis.") &&
        key !== CLEAN_SLATE_KEY &&
        key !== SETTINGS_KEY &&
        key !== THEME_KEY
      ) {
        window.localStorage.removeItem(key)
      }
    }
  } catch {
    /* ignore */
  }
  try {
    window.indexedDB.deleteDatabase(KNOWLEDGE_DB)
  } catch {
    /* ignore */
  }
}

/**
 * Runs once per browser after this release: wipes every old user's local
 * history, account hint and knowledge base so the device starts fresh.
 */
export function runCleanSlateOnce() {
  if (typeof window === "undefined") return
  try {
    if (window.localStorage.getItem(CLEAN_SLATE_KEY) === "1") return
  } catch {
    return
  }
  clearLocalUserData()
  try {
    window.localStorage.setItem(CLEAN_SLATE_KEY, "1")
  } catch {
    /* ignore */
  }
}
