import { Session, safeFetch } from "../vendor/gemini-web/gemini.mjs"
import { withAuthuser } from "../vendor/gemini-web/index.mjs"
import { proxy_context } from "./proxies.ts"

const REQUIRED_PSID = "__Secure-1PSID"
const APISID_NAMES = ["SAPISID", "__Secure-1PAPISID", "__Secure-3PAPISID"]
const MAX_INPUT_BYTES = 65536
const VERIFY_TIMEOUT_MS = 30000

function is_google_domain(domain: string): boolean {
  const host = domain.trim().replace(/^\./, "").toLowerCase()
  return host === "google.com" || host.endsWith(".google.com")
}

export function parse_google_cookies(raw_text: string): Record<string, string> {
  const text = String(raw_text ?? "").trim()
  if (!text || Buffer.byteLength(text, "utf8") > MAX_INPUT_BYTES) {
    throw new Error("Cookie JSON 为空或超过 64KB 限制")
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error("JSON 解析失败，请粘贴 Cookie-Editor 导出的完整 JSON 数组")
  }
  if (!Array.isArray(parsed)) {
    throw new Error("格式不正确，仅支持 Cookie-Editor 导出的 JSON 数组")
  }
  const out: Record<string, string> = {}
  for (const item of parsed) {
    if (!item || typeof item !== "object") continue
    const row = item as Record<string, unknown>
    const name = typeof row.name === "string" ? row.name : ""
    const value = typeof row.value === "string" ? row.value : ""
    const domain = typeof row.domain === "string" ? row.domain : ""
    if (!name || !value || !is_google_domain(domain)) continue
    out[name] = value
  }
  if (!Object.keys(out).length) {
    throw new Error("JSON 中未找到 Google 域 Cookie，请在 gemini.google.com 页面打开 Cookie-Editor 导出")
  }
  if (!out[REQUIRED_PSID]) {
    throw new Error("缺少关键 Cookie __Secure-1PSID，请确认在已登录状态下导出完整 Cookie")
  }
  if (!APISID_NAMES.some((name) => out[name])) {
    throw new Error("缺少签名 Cookie SAPISID，请确认导出内容包含 Google 登录 Cookie")
  }
  return out
}

const MAX_AUTHUSER_INDEX = 9
const MAX_MISSES = 2

export async function verify_google_cookies(cookies: Record<string, string>, proxy_url: string) {
  const found: Array<{ authuser: number; account_id: string; cookies: Record<string, string> }> = []
  const seen_emails = new Set<string>()
  let misses = 0
  for (let authuser = 0; authuser <= MAX_AUTHUSER_INDEX; authuser++) {
    const session = new Session({ cookies, fetchImpl: withAuthuser(safeFetch, authuser) })
    const run = () => session.page(AbortSignal.timeout(VERIFY_TIMEOUT_MS))
    let tokens: any = null
    try {
      tokens = proxy_url ? await proxy_context.run(proxy_url, run) : await run()
    } catch (error: any) {
      if (authuser === 0) {
        throw new Error("请求 Gemini 验证 Cookie 失败：" + String(error?.message ?? error))
      }
    }
    if (!tokens?.at || !tokens?.bl) {
      if (authuser === 0) {
        throw new Error("Gemini 未认可该 Cookie 会话，请确认 PC 浏览器已登录 Gemini 且服务端出口与浏览器一致")
      }
      if (++misses >= MAX_MISSES) break
      continue
    }
    misses = 0
    const email = String(tokens.email || "").trim()
    if (email && seen_emails.has(email.toLowerCase())) continue
    if (email) seen_emails.add(email.toLowerCase())
    found.push({ authuser, account_id: email || "Google 账号", cookies: session.cookies })
  }
  if (!found.length) throw new Error("未识别到任何可用的 Gemini 登录账号")
  return found
}
