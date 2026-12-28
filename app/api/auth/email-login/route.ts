import { NextRequest, NextResponse } from "next/server"
import {
  attachSession,
  clearUnlockFailures,
  readUser,
  signSession,
  verifyEmailLoginToken,
} from "@/lib/auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/auth/email-login — one-click sign-in from a notification email.
 *
 * The token is signed with AUTH_SECRET, bound to the account username/email,
 * and expires after a few days. It is only accepted for the matching account;
 * normal fresh opens still go through the exact-password lock screen.
 */
export async function POST(req: NextRequest) {
  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 })
  }

  const token = typeof body?.token === "string" ? body.token : ""
  const payload = verifyEmailLoginToken(token)
  if (!payload) {
    return NextResponse.json(
      { error: "This sign-in link is invalid or has expired." },
      { status: 401 }
    )
  }

  try {
    const user = await readUser(payload.username)
    if (!user || user.email.toLowerCase() !== payload.email.toLowerCase()) {
      return NextResponse.json(
        { error: "This sign-in link is no longer valid." },
        { status: 401 }
      )
    }

    // Clear any old unlock lockout and issue a fresh 7-day session.
    await clearUnlockFailures(user.username)
    const session = signSession(user.username, user.email, user.ver ?? 1)
    const res = NextResponse.json({
      user: { username: user.username, email: user.email },
      unlocked: true,
    })
    attachSession(res, session)
    return res
  } catch (e) {
    console.error("email login failed:", e)
    return NextResponse.json(
      { error: "Authentication service unavailable. Try again shortly." },
      { status: 500 }
    )
  }
}
