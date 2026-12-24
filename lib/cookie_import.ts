import { Session } from "../vendor/gemini-web/gemini.mjs"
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

export async function verify_google_cookies(cookies: Record<string, string>, proxy_url: string) {
  const session = new Session({ cookies })
  const run = () => session.page(AbortSignal.timeout(VERIFY_TIMEOUT_MS))
  try {
    const tokens = proxy_url ? await proxy_context.run(proxy_url, run) : await run()
    if (!tokens?.at || !tokens?.bl) {
      throw new Error("Gemini 未认可该 Cookie 会话，请确认 PC 浏览器已登录 Gemini 且服务端出口与浏览器一致")
    }
    return { cookies: session.cookies, account_id: tokens.email || "Google 账号" }
  } catch (error: any) {
    const message = String(error?.message ?? error)
    if (message.includes("Gemini 未认可")) throw error
    throw new Error("请求 Gemini 验证 Cookie 失败：" + message)
  }
}
