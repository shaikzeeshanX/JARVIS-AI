import { NextRequest } from "next/server"
import { extractText, getDocumentProxy } from "unpdf"
import mammoth from "mammoth"
import { unzipSync } from "fflate"
import { sessionFromRequest } from "@/lib/auth"
import {
  MAX_UPLOAD_FILES,
  MAX_UPLOAD_FILE_BYTES,
  MAX_UPLOAD_TOTAL_BYTES,
  MAX_UPLOAD_TOTAL_MB,
  UPLOAD_TYPES_LABEL,
} from "@/lib/uploadLimits"

/**
 * POST /api/parse — turns uploaded files into plain text for the knowledge
 * base. Supports PDF, DOCX, PPTX, TXT, MD, CSV, JSON and plain text/log/RTF.
 *
 * Privacy: files are parsed and reduced to text here, then the text is stored
 * in the user's browser (IndexedDB). Nothing is persisted on the server.
 */

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const TEXT_EXT = new Set(["txt", "md", "markdown", "csv", "json", "log", "rtf"])

export interface ParsedFile {
  name: string
  ok: boolean
  chars: number
  text: string
  error?: string
}

function decodeXmlText(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
}

/** PPTX is a ZIP of XML slides — pull the readable text out of each slide. */
function extractPptxText(buffer: Buffer): string {
  const files = unzipSync(new Uint8Array(buffer))
  const decoder = new TextDecoder()
  const slideNames = Object.keys(files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number(a.match(/(\d+)\.xml$/)?.[1] ?? 0)
      const nb = Number(b.match(/(\d+)\.xml$/)?.[1] ?? 0)
      return na - nb
    })

  const slides: string[] = []
  for (let i = 0; i < slideNames.length; i++) {
    const xml = decoder.decode(files[slideNames[i]])
    const slideNumber = slideNames[i].match(/slide(\d+)\.xml$/i)?.[1] ?? String(i + 1)
    const texts: string[] = []
    const re = /<a:t[^>]*>([\s\S]*?)<\/a:t>/g
    let match: RegExpExecArray | null
    while ((match = re.exec(xml))) {
      const text = decodeXmlText(match[1]).replace(/\s+/g, " ").trim()
      if (text) texts.push(text)
    }
    if (texts.length > 0) {
      slides.push(`Slide ${slideNumber}:\n${texts.join("\n")}`)
    }
  }
  return slides.join("\n\n").trim()
}

async function parseFile(file: File): Promise<ParsedFile> {
  const name = file.name
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : ""

  if (file.size > MAX_UPLOAD_FILE_BYTES) {
    return {
      name,
      ok: false,
      chars: 0,
      text: "",
      error: `File exceeds ${MAX_UPLOAD_TOTAL_MB} MB. Split or compress it and try again.`,
    }
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer())

    if (ext === "pdf") {
      const pdf = await getDocumentProxy(new Uint8Array(buffer))
      const { text } = await extractText(pdf, { mergePages: true })
      const clean = text.replace(/\n{3,}/g, "\n\n").trim()
      return {
        name,
        ok: clean.length > 0,
        chars: clean.length,
        text: clean,
        error: clean.length > 0 ? undefined : "No extractable text (scanned image PDF?).",
      }
    }

    if (ext === "docx") {
      const result = await mammoth.extractRawText({ buffer })
      const clean = result.value.replace(/\n{3,}/g, "\n\n").trim()
      return {
        name,
        ok: clean.length > 0,
        chars: clean.length,
        text: clean,
        error: clean.length > 0 ? undefined : "No extractable text in this document.",
      }
    }

    if (ext === "pptx") {
      const clean = extractPptxText(buffer)
      return {
        name,
        ok: clean.length > 0,
        chars: clean.length,
        text: clean,
        error: clean.length > 0 ? undefined : "No extractable text in this presentation.",
      }
    }

    if (ext === "ppt") {
      return {
        name,
        ok: false,
        chars: 0,
        text: "",
        error: "Old .ppt files aren't supported. Save it as .pptx and upload again.",
      }
    }

    if (TEXT_EXT.has(ext) || ext === "") {
      const clean = buffer.toString("utf-8").replace(/\u0000/g, "").trim()
      return {
        name,
        ok: clean.length > 0,
        chars: clean.length,
        text: clean,
        error: clean.length > 0 ? undefined : "File is empty.",
      }
    }

    return {
      name,
      ok: false,
      chars: 0,
      text: "",
      error: `Unsupported type ".${ext}". Use ${UPLOAD_TYPES_LABEL}.`,
    }
  } catch (e) {
    console.error("Parse failed for", name, e)
    return { name, ok: false, chars: 0, text: "", error: "Could not read this file." }
  }
}

export async function POST(req: NextRequest) {
  // Server-side gate: authenticated sessions only.
  if (!sessionFromRequest(req)) {
    return Response.json(
      { error: "Not authenticated. Log in through the terminal." },
      { status: 401 }
    )
  }

  let form: FormData
  try {
    form = await req.formData()
  } catch {
    return Response.json({ error: "Expected multipart form data." }, { status: 400 })
  }

  const files = form.getAll("files").filter((f): f is File => f instanceof File)
  if (files.length === 0) {
    return Response.json({ error: "No files provided." }, { status: 400 })
  }
  if (files.length > MAX_UPLOAD_FILES) {
    return Response.json(
      {
        error:
          `Too many files selected (${files.length}). Maximum is ${MAX_UPLOAD_FILES} files per upload. ` +
          `Please split the folder into smaller batches and try again.`,
      },
      { status: 400 }
    )
  }

  const totalBytes = files.reduce((sum, f) => sum + f.size, 0)
  if (totalBytes > MAX_UPLOAD_TOTAL_BYTES) {
    const totalMb = (totalBytes / (1024 * 1024)).toFixed(1)
    return Response.json(
      {
        error:
          `These files total ${totalMb} MB. Maximum upload size is ${MAX_UPLOAD_TOTAL_MB} MB per batch. ` +
          `Please split the folder into smaller batches or choose fewer/smaller files and try again.`,
      },
      { status: 413 }
    )
  }

  const parsed: ParsedFile[] = []
  for (const f of files) {
    parsed.push(await parseFile(f))
  }

  return Response.json({ files: parsed })
}
