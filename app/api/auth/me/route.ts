import { NextRequest, NextResponse } from "next/server"
import { clearSession, readUser, sessionFromRequest } from "@/lib/auth"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * GET /api/auth/me — who is signed in (verifies the cookie server-side).
 *
 * Also confirms the account record still exists: a cookie from a deleted /
 * purged user is treated as signed out, so old sessions cannot linger.
 */
export async function GET(req: NextRequest) {
  const session = sessionFromRequest(req)
  if (!session) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 })
  }

  const user = await readUser(session.u)
  // A password reset bumps the version — sessions issued before it die here.
  if (!user || (session.v ?? 1) !== (user.ver ?? 1)) {
    const res = NextResponse.json({ error: "Not authenticated." }, { status: 401 })
    clearSession(res)
    return res
  }

  return NextResponse.json({
    user: { username: user.username, email: user.email },
    exp: session.exp,
  })
}
