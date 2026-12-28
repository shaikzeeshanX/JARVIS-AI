import { NextRequest, NextResponse } from "next/server"
import {
  clearUnlockFailures,
  deletePasswordReset,
  hashPassword,
  readPasswordReset,
  readUser,
  resetTokenMatches,
  updateUserPassword,
  validators,
} from "@/lib/auth"
import { sendPasswordChangedEmail } from "@/lib/mail"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/auth/reset-password — set a new password with a reset token.
 *
 * The token is `<username>.<256-bit secret>`; only its SHA-256 hash is
 * stored server-side with a 15-minute expiry. Tokens are single-use (the
 * stored hash is deleted on success) and a fresh forgot-password request
 * overwrites (invalidates) any previous token. On success the password
 * version bumps — revoking every previously issued session at /me — the
 * unlock lockout is cleared, and a security alert email is sent. No new
 * session is issued here: the user signs in with the new password, so a
 * leaked link never silently becomes a signed-in session.
 */
const INVALID_LINK = {
  error:
    "This reset link is invalid or has expired. Request a new one with: forgot password <your-gmail>",
}

export async function POST(req: NextRequest) {
  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 })
  }

  const token = typeof body?.token === "string" ? body.token : ""
  // Exact password: never trimmed — spaces/symbols/case all matter.
  const password = String(body?.password ?? "")

  const policyError = validators.password(password)
  if (policyError) {
    return NextResponse.json({ error: policyError }, { status: 400 })
  }

  const dot = token.lastIndexOf(".")
  const username = dot > 0 ? token.slice(0, dot) : ""
  const secret = dot > 0 ? token.slice(dot + 1) : ""
  if (!username || !/^[0-9a-f]{64}$/i.test(secret)) {
    return NextResponse.json(INVALID_LINK, { status: 401 })
  }

  try {
    const rec = await readPasswordReset(username)
    if (!rec) {
      return NextResponse.json(INVALID_LINK, { status: 401 })
    }
    if (rec.exp < Date.now()) {
      await deletePasswordReset(username).catch(() => {})
      return NextResponse.json(INVALID_LINK, { status: 401 })
    }
    if (!resetTokenMatches(token, rec.h)) {
      return NextResponse.json(INVALID_LINK, { status: 401 })
    }

    const user = await readUser(username)
    if (!user) {
      return NextResponse.json(INVALID_LINK, { status: 401 })
    }

    const changed = await updateUserPassword(user.username, hashPassword(password))
    if (!changed) {
      return NextResponse.json(INVALID_LINK, { status: 401 })
    }

    // Single-use: burn the token, clear any lockout, alert the account email.
    await deletePasswordReset(user.username).catch(() => {})
    await clearUnlockFailures(user.username).catch(() => {})
    await sendPasswordChangedEmail({
      username: user.username,
      email: user.email,
    })
    console.log(`[auth] password reset completed for ${user.username}`)
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error("reset-password failed:", e)
    return NextResponse.json(
      { error: "Something went wrong. Please try again in a moment." },
      { status: 500 }
    )
  }
}
