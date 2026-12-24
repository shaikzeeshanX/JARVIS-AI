"use client"

import dynamic from "next/dynamic"

/**
 * JARVIS's core — the squishy cyan orb. Loaded client-only because it needs
 * WebGL, and it renders nothing (no layout shift, no crash) when WebGL is
 * unavailable.
 *
 * `fill` makes it take over its parent completely (welcome screen).
 * While JARVIS is responding (`busy`), the core breathes — a slow zoom pulse.
 * The pulse scales an inner layer inside a clipped frame, so the cube can
 * never spill out of its column while talking.
 */

const SquishCube = dynamic(() => import("./SquishCube"), { ssr: false })

export default function JarvisOrb({
  size = 120,
  busy = false,
  speaking = false,
  listening = false,
  fill = false,
  zoom = 112,
}: {
  size?: number
  busy?: boolean
  /** JARVIS is reading aloud: the core zooms in and out with the voice. */
  speaking?: boolean
  /** Mic is on: light-blue core reacts/zooms while the user speaks. */
  listening?: boolean
  fill?: boolean
  /** How much of the box the cube fills. >100 crops in for a close-up. */
  zoom?: number
}) {
  const pulse = listening
    ? "animate-listen"
    : speaking
      ? "animate-speak"
      : busy
        ? "animate-breathe"
        : ""
  return (
    <div
      className={`relative overflow-hidden ${fill ? "h-full w-full" : "shrink-0"}`}
      style={fill ? undefined : { width: size, height: size }}
    >
      <div className={`h-full w-full origin-center will-change-transform ${pulse}`}>
        <SquishCube
          color={listening ? "#7dd3fc" : speaking || busy ? "#38bdf8" : "#0fa3ff"}
          speed={listening ? 18 : speaking ? 16 : busy ? 12 : 7}
          shine={9}
          round={7}
          sizePercent={zoom}
          style={{ minWidth: fill ? 0 : size, minHeight: fill ? 0 : size }}
        />
      </div>
    </div>
  )
}
