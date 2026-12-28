/**
 * JARVIS transactional email notifications.
 *
 * Server-only. Supports (in auto-detected order):
 *   - Gmail SMTP via GMAIL_USER + GMAIL_APP_PASSWORD
 *   - Generic SMTP via SMTP_HOST + SMTP_USER + SMTP_PASS
 *   - Brevo HTTP API via BREVO_API_KEY
 *   - Resend HTTP API via RESEND_API_KEY
 *
 * When no provider is configured the sign-in flow still succeeds; email is
 * simply skipped and a warning is logged server-side.
 */

import nodemailer from "nodemailer"
import {
  EMAIL_LOGIN_TTL_SECONDS,
  signEmailLoginToken,
} from "@/lib/auth"

export interface MailResult {
  sent: boolean
  provider?: "gmail" | "smtp" | "brevo" | "resend"
  error?: string
}

function appBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    process.env.JARVIS_APP_URL
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : ""
  const raw = configured || vercel || "https://jarvis-nu-three-97.vercel.app"
  return raw.replace(/\/+$/, "")
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

function cleanHeader(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim()
}

function gmailCredentials(): { user: string; pass: string } | null {
  const user = process.env.GMAIL_USER?.trim()
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "")
  if (!user || !pass) return null
  return { user, pass }
}

function smtpCredentials(): {
  host: string
  port: number
  secure: boolean
  user: string
  pass: string
} | null {
  const host = process.env.SMTP_HOST?.trim()
  const user = process.env.SMTP_USER?.trim()
  const pass = process.env.SMTP_PASS
  if (!host || !user || !pass) return null
  const port = Number(process.env.SMTP_PORT || 587)
  return {
    host,
    port,
    secure: process.env.SMTP_SECURE
      ? process.env.SMTP_SECURE === "true"
      : port === 465,
    user,
    pass,
  }
}

function fromAddress(fallbackEmail: string): string {
  const configured = process.env.MAIL_FROM?.trim()
  const value = configured || `JARVIS <${fallbackEmail}>`
  return cleanHeader(value)
}

function emailFromHeader(from: string, fallback: string): string {
  const match = from.match(/<([^>]+)>/)
  return (match?.[1] || from || fallback).trim()
}

function buildMessage(username: string, email: string) {
  const safeName = cleanHeader(username)
  const token = signEmailLoginToken(username, email)
  const loginUrl = `${appBaseUrl()}/#jarvis-email-login=${encodeURIComponent(token)}`
  const days = Math.round(EMAIL_LOGIN_TTL_SECONDS / 86400)
  const subject = cleanHeader(
    `Hi ${safeName}, JARVIS got new features — just have a look`
  )

  const text = [
    `Hi ${safeName},`,
    "",
    "JARVIS got more new features — just have a look.",
    "",
    "Open JARVIS in one click:",
    loginUrl,
    "",
    `This private link signs you straight into your JARVIS account and expires in ${days} days.`,
    "If you were not expecting this message, you can safely ignore it.",
    "",
    "— JARVIS AI",
  ].join("\n")

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#070b14;font-family:Arial,Helvetica,sans-serif;color:#e6edf7;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#070b14;padding:28px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#0e1626;border:1px solid #23324a;border-radius:18px;overflow:hidden;">
            <tr>
              <td style="padding:26px 28px 8px 28px;">
                <p style="margin:0 0 8px 0;color:#38e8ff;font-size:12px;letter-spacing:2px;font-weight:700;">✦ JARVIS AI</p>
                <h1 style="margin:0;color:#f4f8ff;font-size:22px;line-height:1.35;">Hi ${escapeHtml(safeName)}, JARVIS got new features — just have a look</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 28px 6px 28px;color:#b8c7dc;font-size:15px;line-height:1.65;">
                <p style="margin:0 0 14px 0;">JARVIS got more new features — just have a look.</p>
                <p style="margin:0 0 22px 0;">
                  <a href="${loginUrl}" style="display:inline-block;background:#38e8ff;color:#06101c;text-decoration:none;font-weight:700;font-size:15px;padding:13px 24px;border-radius:12px;">Open JARVIS →</a>
                </p>
                <p style="margin:0 0 18px 0;font-size:13px;line-height:1.6;color:#8fa3bd;">
                  This one-click link signs you straight into your JARVIS account and expires in ${days} days.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 28px 24px 28px;border-top:1px solid #1c2a40;color:#6f829e;font-size:11px;line-height:1.6;">
                You received this because this Gmail address is linked to a JARVIS account.<br />
                If you were not expecting this message, you can safely ignore it.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`

  return { subject, text, html, loginUrl }
}

async function responseError(res: Response): Promise<string> {
  const raw = await res.text().catch(() => "")
  return raw ? raw.slice(0, 500) : `HTTP ${res.status}`
}

async function withTimeout<T>(fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12_000)
  try {
    return await fn(controller.signal)
  } finally {
    clearTimeout(timer)
  }
}

async function sendViaResend(
  to: string,
  subject: string,
  html: string,
  text: string,
  fallbackEmail: string
): Promise<MailResult> {
  const apiKey = process.env.RESEND_API_KEY!
  const from = fromAddress(fallbackEmail)
  const res = await withTimeout((signal) =>
    fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [to], subject, html, text }),
      signal,
    })
  )
  if (!res.ok) return { sent: false, provider: "resend", error: await responseError(res) }
  return { sent: true, provider: "resend" }
}

async function sendViaBrevo(
  to: string,
  subject: string,
  html: string,
  text: string,
  fallbackEmail: string
): Promise<MailResult> {
  const apiKey = process.env.BREVO_API_KEY!
  const from = fromAddress(fallbackEmail)
  const senderEmail = emailFromHeader(
    process.env.MAIL_FROM_EMAIL || from,
    fallbackEmail
  )
  const res = await withTimeout((signal) =>
    fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: "JARVIS", email: senderEmail },
        to: [{ email: to }],
        subject,
        htmlContent: html,
        textContent: text,
      }),
      signal,
    })
  )
  if (!res.ok) return { sent: false, provider: "brevo", error: await responseError(res) }
  return { sent: true, provider: "brevo" }
}

async function sendViaSmtp(
  provider: "gmail" | "smtp",
  to: string,
  subject: string,
  html: string,
  text: string,
  fallbackEmail: string
): Promise<MailResult> {
  const config =
    provider === "gmail"
      ? (() => {
          const creds = gmailCredentials()
          if (!creds) return null
          return {
            host: "smtp.gmail.com",
            port: 465,
            secure: true,
            user: creds.user,
            pass: creds.pass,
          }
        })()
      : smtpCredentials()
  if (!config) return { sent: false, provider, error: "SMTP credentials missing" }

  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: 12_000,
    greetingTimeout: 12_000,
    socketTimeout: 15_000,
  })
  try {
    await transporter.sendMail({
      from: fromAddress(config.user || fallbackEmail),
      to,
      subject,
      html,
      text,
    })
    return { sent: true, provider }
  } catch (e: any) {
    return { sent: false, provider, error: String(e?.message || e).slice(0, 500) }
  } finally {
    transporter.close()
  }
}

export function mailProviderConfigured(): boolean {
  const wanted = process.env.MAIL_PROVIDER?.trim().toLowerCase()
  if (wanted === "gmail") return !!gmailCredentials()
  if (wanted === "smtp") return !!smtpCredentials()
  if (wanted === "brevo") return !!process.env.BREVO_API_KEY
  if (wanted === "resend") return !!process.env.RESEND_API_KEY
  return !!(
    gmailCredentials() ||
    smtpCredentials() ||
    process.env.BREVO_API_KEY ||
    process.env.RESEND_API_KEY
  )
}

/** Shared provider dispatch. Callers handle their own logging context. */
async function deliverEmail(
  to: string,
  subject: string,
  html: string,
  text: string,
  fallbackEmail: string
): Promise<MailResult> {
  const wanted = process.env.MAIL_PROVIDER?.trim().toLowerCase()
  try {
    if (wanted === "gmail") {
      return await sendViaSmtp("gmail", to, subject, html, text, fallbackEmail)
    } else if (wanted === "smtp") {
      return await sendViaSmtp("smtp", to, subject, html, text, fallbackEmail)
    } else if (wanted === "brevo") {
      return process.env.BREVO_API_KEY
        ? await sendViaBrevo(to, subject, html, text, fallbackEmail)
        : { sent: false, error: "BREVO_API_KEY missing" }
    } else if (wanted === "resend") {
      return process.env.RESEND_API_KEY
        ? await sendViaResend(to, subject, html, text, fallbackEmail)
        : { sent: false, error: "RESEND_API_KEY missing" }
    } else if (gmailCredentials()) {
      return await sendViaSmtp("gmail", to, subject, html, text, fallbackEmail)
    } else if (smtpCredentials()) {
      return await sendViaSmtp("smtp", to, subject, html, text, fallbackEmail)
    } else if (process.env.BREVO_API_KEY) {
      return await sendViaBrevo(to, subject, html, text, fallbackEmail)
    } else if (process.env.RESEND_API_KEY) {
      return await sendViaResend(to, subject, html, text, fallbackEmail)
    }
    return { sent: false, error: "No mail provider configured" }
  } catch (e: any) {
    return { sent: false, error: String(e?.message || e).slice(0, 500) }
  }
}

function defaultFallbackEmail(): string {
  return (
    process.env.MAIL_FROM_EMAIL ||
    process.env.GMAIL_USER ||
    "shaikzeeshan90047@gmail.com"
  )
}

export async function sendFeatureNotificationEmail({
  username,
  email,
}: {
  username: string
  email: string
}): Promise<MailResult> {
  const to = email?.trim()
  if (!to) return { sent: false, error: "No email address on account" }

  const { subject, text, html } = buildMessage(username, to)
  const result = await deliverEmail(to, subject, html, text, defaultFallbackEmail())
  if (!result.sent) {
    console.warn(
      `[mail] JARVIS notification not sent to ${to}: ${result.error ?? "unknown error"}`
    )
  }
  return result
}

/**
 * Password-reset link email. The token travels in the URL fragment (never
 * sent to servers/logs) and is single-use + 15-minute expiry server-side.
 */
export async function sendPasswordResetEmail({
  username,
  email,
  token,
}: {
  username: string
  email: string
  token: string
}): Promise<MailResult> {
  const to = email?.trim()
  if (!to) return { sent: false, error: "No email address on account" }
  const safeName = cleanHeader(username)
  const resetUrl = `${appBaseUrl()}/#jarvis-reset-password=${encodeURIComponent(token)}`
  const subject = cleanHeader("Reset your JARVIS password")
  const text = [
    `Hi ${safeName},`,
    "",
    "We received a request to reset your JARVIS password.",
    "",
    "Choose a new password here (link expires in 15 minutes, single use):",
    resetUrl,
    "",
    "If you did not request this, ignore this email — your password stays the same.",
    "",
    "— JARVIS AI",
  ].join("\n")
  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#070b14;font-family:Arial,Helvetica,sans-serif;color:#e6edf7;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#070b14;padding:28px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#0e1626;border:1px solid #23324a;border-radius:18px;overflow:hidden;">
            <tr>
              <td style="padding:26px 28px 8px 28px;">
                <p style="margin:0 0 8px 0;color:#38e8ff;font-size:12px;letter-spacing:2px;font-weight:700;">✦ JARVIS AI</p>
                <h1 style="margin:0;color:#f4f8ff;font-size:22px;line-height:1.35;">Reset your JARVIS password</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:14px 28px 6px 28px;color:#b8c7dc;font-size:15px;line-height:1.65;">
                <p style="margin:0 0 14px 0;">Hi ${escapeHtml(safeName)}, we received a request to reset your JARVIS password.</p>
                <p style="margin:0 0 22px 0;">
                  <a href="${resetUrl}" style="display:inline-block;background:#38e8ff;color:#06101c;text-decoration:none;font-weight:700;font-size:15px;padding:13px 24px;border-radius:12px;">Choose a new password →</a>
                </p>
                <p style="margin:0 0 18px 0;font-size:13px;line-height:1.6;color:#8fa3bd;">
                  This link expires in 15 minutes and works once. If you did not request it, ignore this email — your password stays the same.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
  const result = await deliverEmail(to, subject, html, text, defaultFallbackEmail())
  if (!result.sent) {
    console.warn(
      `[mail] password reset email not sent to ${to}: ${result.error ?? "unknown error"}`
    )
  }
  return result
}

/** Security alert sent after a successful password change. */
export async function sendPasswordChangedEmail({
  username,
  email,
}: {
  username: string
  email: string
}): Promise<MailResult> {
  const to = email?.trim()
  if (!to) return { sent: false, error: "No email address on account" }
  const safeName = cleanHeader(username)
  const subject = cleanHeader("Your JARVIS password was changed")
  const text = [
    `Hi ${safeName},`,
    "",
    "Your JARVIS password was just changed.",
    "All previous sign-ins were signed out. If this was not you, open JARVIS and use",
    "\"forgot password <your-gmail>\" in the terminal right away to secure your account.",
    "",
    "— JARVIS AI",
  ].join("\n")
  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#070b14;font-family:Arial,Helvetica,sans-serif;color:#e6edf7;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#070b14;padding:28px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#0e1626;border:1px solid #23324a;border-radius:18px;overflow:hidden;">
            <tr>
              <td style="padding:26px 28px 24px 28px;color:#b8c7dc;font-size:15px;line-height:1.65;">
                <p style="margin:0 0 8px 0;color:#38e8ff;font-size:12px;letter-spacing:2px;font-weight:700;">✦ JARVIS AI</p>
                <h1 style="margin:0 0 14px 0;color:#f4f8ff;font-size:22px;line-height:1.35;">Your JARVIS password was changed</h1>
                <p style="margin:0;">Hi ${escapeHtml(safeName)}, your password was just changed and all previous sign-ins were signed out. If this was not you, open JARVIS and use “forgot password &lt;your-gmail&gt;” in the terminal right away to secure your account.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`
  const result = await deliverEmail(to, subject, html, text, defaultFallbackEmail())
  if (!result.sent) {
    console.warn(
      `[mail] password-changed alert not sent to ${to}: ${result.error ?? "unknown error"}`
    )
  }
  return result
}
