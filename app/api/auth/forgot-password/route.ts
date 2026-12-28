import { NextRequest, NextResponse } from "next/server"
import { createHash } from "crypto"
import {
  dummyPasswordHash,
  PASSWORD_RESET_MAX_PER_WINDOW,
  readResetWindow,
  readUser,
  recordResetWindow,
  storePasswordReset,
  usernameForEmail,
} from "@/lib/auth"
import { sendPasswordResetEmail } from "@/lib/mail"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/auth/forgot-password — request a password reset link by email.
 *
 * Security design (defense-in-depth):
 *  - ALWAYS returns the same generic 200 response, whether or not the
 *    email exists — account enumeration via responses is impossible.
 *  - Unknown emails still burn one PBKDF2 evaluation (timing blunting).
 *  - Per-email rate limit: max 3 reset emails per 15 minutes; further
 *    requests are silently dropped with the same generic response, so
 *    nobody can mail-bomb an inbox or burn the sender's quota.
 *  - The link carries a 256-bit random token (URL fragment, never logged);
 *    only its SHA-256 hash is stored, expiring in 30 minutes, single-use.
 *  - Mail failures never change the response (and never block sign-in).
 */
const GENERIC = {
  ok: true,
  message:
    "If an account exists for that email, a reset link is on its way.",
}

export async function POST(req: NextRequest) {
  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json(GENERIC)
  }

  const email = String(body?.email ?? "").trim().toLowerCase()
  // Malformed input gets the same generic answer — no information either way.
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return NextResponse.json(GENERIC)
  }

  try {
    const key = createHash("sha256").update(email).digest("hex").slice(0, 32)
    const win = await readResetWindow(key)
    const now = Date.now()
    if (win.count >= PASSWORD_RESET_MAX_PER_WINDOW && win.until > now) {
      // Silently drop — identical generic response, no email sent.
      return NextResponse.json(GENERIC)
    }
    await recordResetWindow(key, win)

    const username = await usernameForEmail(email)
    const user = username ? await readUser(username) : null
    if (!user) {
      dummyPasswordHash()
      return NextResponse.json(GENERIC)
    }

    const token = await storePasswordReset(user.username)
    await sendPasswordResetEmail({
      username: user.username,
      email: user.email,
      token,
    })
    console.log(`[auth] password reset requested for ${user.username}`)
    return NextResponse.json(GENERIC)
  } catch (e) {
    console.error("forgot-password failed:", e)
    return NextResponse.json(GENERIC)
  }
}
