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
const ACCOUNTS_KEY = "jarvis.accounts.v1"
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
  const clean: AccountHint = {
    username: user.username,
    email: user.email,
  }
  try {
    window.localStorage.setItem(ACCOUNT_KEY, JSON.stringify(clean))
  } catch {
    /* storage unavailable — lock screen will fall back to the session cookie */
  }
  rememberKnownAccount(clean)
}

function readKnownAccountsRaw(): AccountHint[] {
  if (typeof window === "undefined") return []
  try {
    const raw = window.localStorage.getItem(ACCOUNTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (a): a is AccountHint =>
          !!a &&
          typeof a.username === "string" &&
          a.username.length > 0
      )
      .map((a) => ({
        username: a.username,
        email: typeof a.email === "string" ? a.email : undefined,
      }))
  } catch {
    return []
  }
}

function rememberKnownAccount(user: AccountHint) {
  if (typeof window === "undefined") return
  try {
    const list = readKnownAccountsRaw()
    const username = user.username.toLowerCase()
    const email = user.email?.toLowerCase()
    const idx = list.findIndex(
      (a) =>
        a.username.toLowerCase() === username ||
        (!!email && (a.email ?? "").toLowerCase() === email)
    )
    if (idx >= 0) {
      list[idx] = {
        username: user.username,
        email: user.email ?? list[idx].email,
      }
    } else {
      list.push({ username: user.username, email: user.email })
    }
    window.localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list))
  } catch {
    /* storage unavailable — terminal can still use create/login */
  }
}

/**
 * Accounts this device has seen (current + previously used/created accounts).
 * Used by the terminal /switch command so it only lists usernames and Gmail
 * addresses already linked to this browser, never every global account.
 */
export function loadKnownAccounts(): AccountHint[] {
  if (typeof window === "undefined") return []
  const list = readKnownAccountsRaw()
  const current = loadAccountHint()
  if (current) {
    const exists = list.some(
      (a) => a.username.toLowerCase() === current.username.toLowerCase()
    )
    if (!exists) list.push(current)
  }
  return list
}

export function clearAccountHint() {
  if (typeof window === "undefined") return
  try {
    window.localStorage.removeItem(ACCOUNT_KEY)
  } catch {
    /* ignore */
  }
}

/**
 * Remove this device's local copy of user data (history + knowledge base).
 * Pass `{ keepAccounts: true }` when switching accounts so the device account
 * list stays available while the previous user's chats/documents are wiped.
 */
export function clearLocalUserData(opts?: { keepAccounts?: boolean }) {
  if (typeof window === "undefined") return
  const keepAccounts = opts?.keepAccounts === true
  try {
    window.localStorage.removeItem(CONVERSATIONS_KEY)
    if (!keepAccounts) window.localStorage.removeItem(ACCOUNT_KEY)
    // Clear any other legacy jarvis.* keys, but keep the clean-slate marker
    // and the device-level assistant settings and theme.
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const key = window.localStorage.key(i)
      if (
        key &&
        key.startsWith("jarvis.") &&
        key !== CLEAN_SLATE_KEY &&
        key !== SETTINGS_KEY &&
        key !== THEME_KEY &&
        !(keepAccounts && (key === ACCOUNTS_KEY || key === ACCOUNT_KEY))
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
