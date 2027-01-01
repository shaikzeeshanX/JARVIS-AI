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
  voiceLevel = 0,
  fill = false,
  zoom = 112,
  research = false,
}: {
  size?: number
  busy?: boolean
  /** JARVIS is reading aloud: the core zooms in and out with the voice. */
  speaking?: boolean
  /** Mic is on: calm soft light-blue (no zoom/spin/shine while waiting). */
  listening?: boolean
  /** Live mic level 0..1 — brightens to light blue while the user speaks. */
  voiceLevel?: number
  /** Research session: light-green palette instead of blue. */
  research?: boolean
  fill?: boolean
  /** How much of the box the cube fills. >100 crops in for a close-up. */
  zoom?: number
}) {
  const userSpeaking = listening && voiceLevel > 0.12
  // Zoom animation runs ONLY while the user's voice is coming in; at all
  // other times the cube sits perfectly still in place.
  const pulse = userSpeaking
    ? "animate-voice"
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
          color={
            research
              ? listening
                ? userSpeaking
                  ? "#6ee7b7"
                  : "#639c84"
                : speaking || busy
                  ? "#34d399"
                  : "#2fbd7d"
              : listening
                ? userSpeaking
                  ? "#7dd3fc"
                  : "#5f93c4"
                : speaking || busy
                  ? "#38bdf8"
                  : "#0fa3ff"
          }
          speed={listening ? (userSpeaking ? 10 : 7) : speaking ? 14 : busy ? 10 : 7}
          shine={listening ? (userSpeaking ? 5 : 3) : speaking || busy ? 8 : 9}
          round={7}
          sizePercent={zoom}
          style={{ minWidth: fill ? 0 : size, minHeight: fill ? 0 : size }}
        />
      </div>
    </div>
  )
}
