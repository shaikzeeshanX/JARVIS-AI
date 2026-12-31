import { NextRequest, NextResponse } from "next/server"
import {
  attachSession,
  claimFeatureNotify,
  clearUnlockFailures,
  MAX_UNLOCK_FAILS,
  readThrottle,
  readUser,
  recordUnlockFailure,
  sessionFromRequest,
  signSession,
  verifyPassword,
} from "@/lib/auth"
import { sendFeatureNotificationEmail } from "@/lib/mail"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/auth/unlock — the Linux-terminal password gate.
 *
 * Works in two situations:
 *   1. A valid session cookie exists → we know WHO is locked and verify the
 *      password AGAIN on every fresh open (like a locked workstation).
 *   2. No session cookie (expired / cleared), but this device still has the
 *      account hint → the client sends `username` + password, so the user
 *      still only has to type the exact password they chose at creation.
 *
 * The password is compared exactly (no trimming — symbols/spaces/case all
 * matter). Repeated failures are counted server-side: after MAX_UNLOCK_FAILS
 * wrong passwords the account is refused for UNLOCK_LOCKOUT_MS, even if the
 * next password happens to be right. A reload does not reset the counter.
 */
export async function POST(req: NextRequest) {
  const session = sessionFromRequest(req)

  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 })
  }

  const password = String(body?.password ?? "")
  const requestedUser = String(body?.username ?? "").trim()
  const username = session?.u || requestedUser

  if (!username) {
    return NextResponse.json(
      { error: "No account selected. Create an account or sign in from the account gate." },
      { status: 401 }
    )
  }
  if (!password) {
    return NextResponse.json({ error: "Enter your password." }, { status: 400 })
  }

  try {
    // Refuse while a lockout window is still running.
    const throttle = await readThrottle(username)
    const now = Date.now()
    if (throttle.until > now) {
      const seconds = Math.ceil((throttle.until - now) / 1000)
      return NextResponse.json(
        {
          error: `Too many failed attempts. Try again in ${seconds}s.`,
          retryAfter: seconds,
        },
        { status: 429 }
      )
    }

    const user = await readUser(username)
    if (!user || !verifyPassword(password, user.pass)) {
      // Only count attempts against accounts that actually exist.
      if (!user) {
        return NextResponse.json(
          {
            error: "Access denied. Incorrect password.",
            code: "no_account",
          },
          { status: 401 }
        )
      }
      const next = await recordUnlockFailure(user.username, throttle)
      if (next.until > now) {
        const seconds = Math.ceil((next.until - now) / 1000)
        return NextResponse.json(
          {
            error: `Too many failed attempts. Locked for ${seconds}s.`,
            retryAfter: seconds,
          },
          { status: 429 }
        )
      }
      return NextResponse.json(
        {
          error: "Access denied. Incorrect password.",
          attemptsLeft: MAX_UNLOCK_FAILS - next.fails,
        },
        { status: 401 }
      )
    }

    // Correct → clear the failure count and mint a fresh 7-day session.
    await clearUnlockFailures(user.username)
    const token = signSession(user.username, user.email, user.ver ?? 1)
    const res = NextResponse.json({
      user: { username: user.username, email: user.email },
      unlocked: true,
    })
    attachSession(res, token)
    // Notify the user's Gmail (max once per 30 days); failures never block unlocking.
    if (await claimFeatureNotify(user.username)) {
      await sendFeatureNotificationEmail({
        username: user.username,
        email: user.email,
      })
    }
    return res
  } catch (e) {
    console.error("unlock failed:", e)
    return NextResponse.json(
      { error: "Authentication service unavailable. Try again shortly." },
      { status: 500 }
    )
  }
}
