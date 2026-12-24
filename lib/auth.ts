import { createHmac, timingSafeEqual } from "node:crypto"
import type { Config, Req, SessionPayload } from "./types.ts"

const COOKIE = "k2a_session"

export function parse_cookies(req: Req): Record<string, string> {
  const out: Record<string, string> = {}
  const raw = req.headers.cookie
  if (!raw) return out
  for (const part of String(raw).split(";")) {
    const idx = part.indexOf("=")
    if (idx < 0) continue
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim())
  }
  return out
}

export function sign_session(config: Config, username: string): string {
  const payload = { u: username, exp: Date.now() + config.session_hours * 3600_000 }
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url")
  const sig = createHmac("sha256", config.session_secret).update(body).digest("base64url")
  return `${body}.${sig}`
}

export function verify_session(config: Config, token: string | undefined): SessionPayload | null {
  if (!token || typeof token !== "string") return null
  const parts = token.split(".")
  if (parts.length !== 2) return null
  const [body, sig] = parts
  const expect = createHmac("sha256", config.session_secret).update(body).digest("base64url")
  const a = Buffer.from(sig)
  const b = Buffer.from(expect)
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload
    if (!payload?.u || !payload?.exp || payload.exp < Date.now()) return null
    return payload
  } catch {
    return null
  }
}

export function session_of(config: Config, req: Req): SessionPayload | null {
  return verify_session(config, parse_cookies(req)[COOKIE])
}

export function session_cookie(token: string): string {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`
}

export function clear_cookie(): string {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
}

export function check_login(config: Config, username: string, password: string): boolean {
  const a = Buffer.from(String(username ?? ""))
  const b = Buffer.from(String(config.admin_user ?? ""))
  const c = Buffer.from(String(password ?? ""))
  const d = Buffer.from(String(config.admin_password ?? ""))
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false
  if (c.length !== d.length || !timingSafeEqual(c, d)) return false
  return true
}