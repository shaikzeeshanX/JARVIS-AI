/**
 * Wipe every JARVIS user account, conversation memory and throttle record
 * from the private Vercel Blob store.
 *
 * Usage:  node scripts/purge-users.mjs
 * Reads BLOB_READ_WRITE_TOKEN from the environment or .env.local.
 */

import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { list, del } from "@vercel/blob"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

// Load .env.local without adding a dependency (do not overwrite real env).
const envPath = path.join(root, ".env.local")
if (fs.existsSync(envPath)) {
  const raw = fs.readFileSync(envPath, "utf8")
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/)
    if (!m) continue
    const key = m[1]
    let value = m[2].trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (process.env[key] === undefined) process.env[key] = value
  }
}

const token = process.env.BLOB_READ_WRITE_TOKEN
if (!token) {
  console.error("BLOB_READ_WRITE_TOKEN is missing (env or .env.local).")
  process.exit(1)
}

async function listPrefix(prefix) {
  const all = []
  let cursor
  for (;;) {
    const options = { prefix, token, limit: 1000 }
    if (cursor) options.cursor = cursor
    const res = await list(options)
    all.push(...res.blobs)
    if (!res.hasMore) break
    cursor = res.cursor
  }
  return all
}

const OWNED_PREFIXES = ["users/", "throttle/"]

const all = await listPrefix("")
console.log(`Blob store currently has ${all.length} blob(s):`)
for (const b of all) console.log(`  ${b.pathname}`)

const owned = all.filter((b) =>
  OWNED_PREFIXES.some((prefix) => b.pathname.startsWith(prefix))
)
const foreign = all.filter(
  (b) => !OWNED_PREFIXES.some((prefix) => b.pathname.startsWith(prefix))
)

if (foreign.length > 0) {
  console.log(`\nKeeping ${foreign.length} non-user blob(s) outside users/ and throttle/.`)
}

if (owned.length === 0) {
  console.log("\nNo user accounts, memories or throttle records to delete.")
} else {
  console.log(`\nDeleting ${owned.length} user blob(s)...`)
  for (let i = 0; i < owned.length; i += 100) {
    const batch = owned.slice(i, i + 100)
    await del(
      batch.map((b) => b.url),
      { token }
    )
    for (const b of batch) console.log(`  deleted ${b.pathname}`)
  }
}

// Verify the purge.
let remaining = 0
for (const prefix of OWNED_PREFIXES) {
  const left = await listPrefix(prefix)
  remaining += left.length
  console.log(`Remaining under ${prefix}: ${left.length}`)
}
console.log(
  remaining === 0
    ? "\nClean slate ready — every user can create a fresh account."
    : `\nWarning: ${remaining} user blob(s) still remain.`
)
