import { Session, safeFetch } from "../vendor/gemini-web/gemini.mjs"
import { withAuthuser } from "../vendor/gemini-web/index.mjs"
import { proxy_context } from "./proxies.ts"

const REQUIRED_PSID = "__Secure-1PSID"
const APISID_NAMES = ["SAPISID", "__Secure-1PAPISID", "__Secure-3PAPISID"]
const MAX_INPUT_BYTES = 262144
const VERIFY_TIMEOUT_MS = 30000

function is_google_domain(domain: string): boolean {
  const host = domain.trim().replace(/^\./, "").toLowerCase()
  return host === "google.com" || host.endsWith(".google.com")
}

function try_json(text: string): unknown {
  try { return JSON.parse(text) } catch { return undefined }
}

function flatten_cookie_rows(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) return []
  const out: Array<Record<string, unknown>> = []
  for (const item of value) {
    if (Array.isArray(item)) out.push(...flatten_cookie_rows(item))
    else if (item && typeof item === "object") out.push(item as Record<string, unknown>)
  }
  return out
}

function split_array_blocks(text: string): string[] {
  const blocks: string[] = []
  let start = -1, depth = 0, in_str = false, escaped = false, last_end = 0
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (in_str) {
      if (escaped) escaped = false
      else if (ch === "\\") escaped = true
      else if (ch === '"') in_str = false
      continue
    }
    if (ch === '"') { in_str = true; continue }
    if (ch === "[") {
      if (depth === 0) {
        const between = text.slice(last_end, i)
        if (between.trim().replace(/,/g, "")) throw new Error("多份 JSON 数组之间存在无法识别的内容，请分段粘贴完整的 JSON 数组")
        start = i
      }
      depth++
    } else if (ch === "]" && depth > 0) {
      depth--
      if (depth === 0 && start >= 0) {
        blocks.push(text.slice(start, i + 1))
        last_end = i + 1
      }
    }
  }
  if (depth !== 0 || in_str) throw new Error("JSON 数组括号未闭合，请粘贴完整的 Cookie-Editor 导出内容")
  if (text.slice(last_end).trim().replace(/,/g, "")) throw new Error("多份 JSON 数组末尾存在无法识别的内容")
  return blocks
}

function rows_to_map(rows: Array<Record<string, unknown>>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const row of rows) {
    const name = typeof row.name === "string" ? row.name : ""
    const value = typeof row.value === "string" ? row.value : ""
    const domain = typeof row.domain === "string" ? row.domain : ""
    if (!name || !value || !is_google_domain(domain)) continue
    out[name] = value
  }
  return out
}

export function parse_google_cookie_groups(raw_text: string): Array<Record<string, string>> {
  const text = String(raw_text ?? "").trim()
  if (!text || Buffer.byteLength(text, "utf8") > MAX_INPUT_BYTES) {
    throw new Error("Cookie JSON 为空或超过 256KB 限制")
  }
  const blocks: unknown[] = []
  const direct = try_json(text)
  if (direct !== undefined) {
    if (!Array.isArray(direct)) throw new Error("格式不正确，请粘贴 Cookie-Editor 导出的 JSON 数组")
    if (direct.length && direct.every((x) => Array.isArray(x))) blocks.push(...direct)
    else blocks.push(direct)
  } else {
    const parts = split_array_blocks(text)
    if (!parts.length) throw new Error("JSON 解析失败，请粘贴 Cookie-Editor 导出的完整 JSON 数组")
    for (const part of parts) {
      const v = try_json(part)
      if (v === undefined) throw new Error("其中一段 JSON 数组解析失败，请检查粘贴是否完整")
      blocks.push(v)
    }
  }

  const merged_by_group = new Map<string, Record<string, string>>()
  for (const block of blocks) {
    const map = rows_to_map(flatten_cookie_rows(block))
    if (!Object.keys(map).length) continue
    const key = map[REQUIRED_PSID] || "__no_psid__"
    merged_by_group.set(key, { ...(merged_by_group.get(key) ?? {}), ...map })
  }
  const groups = Array.from(merged_by_group.values())
  if (!groups.length) {
    throw new Error("JSON 中未找到 Google 域 Cookie，请在 gemini.google.com 页面打开 Cookie-Editor 导出")
  }
  for (const group of groups) {
    if (!group[REQUIRED_PSID]) {
      throw new Error("部分 Cookie 缺少 __Secure-1PSID，请确认在已登录状态下导出完整 Cookie")
    }
    if (!APISID_NAMES.some((name) => group[name])) {
      throw new Error("部分 Cookie 缺少签名 Cookie SAPISID，请确认导出内容完整")
    }
  }
  return groups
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
