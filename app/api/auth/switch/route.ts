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
 * POST /api/auth/switch — verify the chosen account's exact password and
 * move the HttpOnly session cookie to that account.
 *
 * Used by the account terminal's /select + /password flow. Passwords are
 * compared exactly (never trimmed); repeated failures use the same lockout
 * counter as the lock screen.
 */
export async function POST(req: NextRequest) {
  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 })
  }

  const username = String(body?.username ?? "").trim()
  // The terminal's `/password <password>/` command may send two exact
  // candidates (without the command's trailing "/" and with it) so a real
  // password ending in "/" still works. All candidates are checked against
  // the stored hash as ONE attempt so a wrong password only counts once.
  const rawPasswords: unknown[] = Array.isArray(body?.passwords)
    ? body.passwords
    : [body?.password]
  const passwords: string[] = rawPasswords
    .filter((p): p is string => typeof p === "string" && p.length > 0)
    .slice(0, 4)
  if (!username) {
    return NextResponse.json({ error: "Select an account first." }, { status: 400 })
  }
  if (passwords.length === 0) {
    return NextResponse.json({ error: "Enter that account's password." }, { status: 400 })
  }

  try {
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
    const passwordOk =
      !!user && passwords.some((pwd) => verifyPassword(pwd, user.pass))
    if (!user || !passwordOk) {
      if (!user) {
        return NextResponse.json(
          { error: "That account no longer exists. Type /switch ~acc/ to refresh." },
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

    await clearUnlockFailures(user.username)
    const token = signSession(user.username, user.email, user.ver ?? 1)
    const res = NextResponse.json({
      user: { username: user.username, email: user.email },
      unlocked: true,
    })
    attachSession(res, token)

    // Notify the account's Gmail unless it is already the active session.
    const current = sessionFromRequest(req)
    if (
      current?.u?.toLowerCase() !== user.username.toLowerCase() &&
      (await claimFeatureNotify(user.username))
    ) {
      await sendFeatureNotificationEmail({
        username: user.username,
        email: user.email,
      })
    }
    return res
  } catch (e) {
    console.error("switch account failed:", e)
    return NextResponse.json(
      { error: "Authentication service unavailable. Try again shortly." },
      { status: 500 }
    )
  }
}
