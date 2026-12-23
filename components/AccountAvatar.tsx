"use client"

import * as React from "react"

const GRADIENTS = [
  "from-rose-500 to-orange-400",
  "from-sky-500 to-indigo-500",
  "from-emerald-500 to-teal-400",
  "from-violet-500 to-fuchsia-500",
  "from-amber-500 to-yellow-400",
  "from-cyan-500 to-blue-500",
]

function gradientFor(value: string): string {
  let total = 0
  for (let i = 0; i < value.length; i++) total = (total + value.charCodeAt(i)) % 997
  return GRADIENTS[total % GRADIENTS.length]
}

function initialFor(username: string, email?: string | null): string {
  const source = username.trim() || email?.trim() || "U"
  return source.charAt(0).toUpperCase()
}

/**
 * Signed-in account avatar. Tries the account's public Gravatar image (using a
 * SHA-256 email hash so the address is not exposed in the URL), then falls
 * back to a Gmail-style initial avatar derived from the account.
 */
export default function AccountAvatar({
  username,
  email,
  size = 40,
  showStatus = false,
  className = "",
}: {
  username: string
  email?: string | null
  size?: number
  showStatus?: boolean
  className?: string
}) {
  const [hash, setHash] = React.useState<string | null>(null)
  const [failed, setFailed] = React.useState(false)

  React.useEffect(() => {
    let cancelled = false
    setHash(null)
    setFailed(false)

    const mail = email?.trim().toLowerCase()
    if (!mail) return

    const load = async () => {
      try {
        if (!window.crypto?.subtle) return
        const bytes = new TextEncoder().encode(mail)
        const digest = await window.crypto.subtle.digest("SHA-256", bytes)
        const hex = Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("")
        if (!cancelled) setHash(hex)
      } catch {
        /* crypto unavailable — keep the initial avatar */
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [email])

  const showImage = !!hash && !failed
  const gradient = gradientFor(`${username}|${email ?? ""}`)
  const initial = initialFor(username, email)

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      {showImage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`https://www.gravatar.com/avatar/${hash}?s=${Math.max(64, size * 2)}&d=404&r=g`}
          alt={`${username || "User"} profile picture`}
          width={size}
          height={size}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full rounded-full border border-edge object-cover shadow-sm"
        />
      ) : (
        <span
          aria-label={`${username || "User"} avatar`}
          role="img"
          className={`flex h-full w-full items-center justify-center rounded-full border border-white/15 bg-gradient-to-br ${gradient} font-semibold leading-none text-white shadow-sm`}
          style={{ fontSize: Math.max(12, Math.round(size * 0.42)) }}
        >
          {initial}
        </span>
      )}
      {showStatus && (
        <span
          title="Signed in"
          className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-panel bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
        />
      )}
    </span>
  )
}
