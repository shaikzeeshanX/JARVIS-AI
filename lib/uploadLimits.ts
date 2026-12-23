/** Shared upload limits for the browser picker and /api/parse. */
export const MAX_UPLOAD_FILES = 10
export const MAX_UPLOAD_TOTAL_MB = 4
export const MAX_UPLOAD_TOTAL_BYTES = MAX_UPLOAD_TOTAL_MB * 1024 * 1024
export const MAX_UPLOAD_FILE_BYTES = MAX_UPLOAD_TOTAL_BYTES

export const UPLOAD_ACCEPT =
  ".pdf,.docx,.pptx,.ppt,.txt,.md,.markdown,.csv,.json,.log,.rtf"

export const UPLOAD_TYPES_LABEL = "PDF, DOCX, PPTX, TXT, MD, CSV or JSON"
