import type { Account, UsageWindow } from "./types.ts"

const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36"
const MAX_HTML_BYTES = 8 * 1024 * 1024
const FETCH_TIMEOUT_MS = 30_000
const POOL_ORDER: Record<string, { name: string; order: number; aside: boolean }> = {
  GXU_FIVE_HOURLY: { name: "当前用量", order: 0, aside: false },
  GXU_WEEKLY: { name: "每周限额", order: 1, aside: false },
  BOUNDED_CAP_DAILY: { name: "每日额度", order: 2, aside: true },
}

function find_usage_info(node: any, depth: number): any {
  if (!node || typeof node !== "object" || depth > 30) return null
  const pools = node.getUsageInfo?.pools
  if (Array.isArray(pools) && pools.some((p: any) => typeof p?.percentageUsed === "number")) {
    return node.getUsageInfo
  }
  for (const value of Object.values(node)) {
    const found = find_usage_info(value, depth + 1)
    if (found) return found
  }
  return null
}

export async function fetch_account_usage(account: Account) {
  const access = String(account.auth?.access ?? "")
  if (!access || access === "anonymous") throw new Error("访客账号无登录用量")
  let cookies: Record<string, string> = {}
  try {
    cookies = JSON.parse(access)?.cookies ?? {}
  } catch {
    throw new Error("账号凭证格式异常")
  }
  if (!cookies["__Secure-1PSID"]) throw new Error("账号缺少有效登录 Cookie")

  const cookie_text = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ")
  const authuser = Number(account.auth?.metadata?.authuser) || 0
  const url = authuser > 0
    ? `https://gemini.google.com/u/${authuser}/usage?pageId=none`
    : "https://gemini.google.com/usage?pageId=none"

  const res = await fetch(url, {
    headers: {
      cookie: cookie_text,
      "user-agent": USER_AGENT,
      "accept-language": "zh-CN,zh;q=0.9",
      accept: "text/html",
    },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
  if (!res.ok) throw new Error(`用量页面返回 HTTP ${res.status}`)
  const html = await res.text()
  if (html.length > MAX_HTML_BYTES) throw new Error("用量页面内容异常")

  const chunks: string[] = []
  for (const match of html.matchAll(/<script[^>]*data-bg3-relay-preload[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const data = JSON.parse(match[1])
      for (const ev of data?.events ?? []) {
        if (ev?.kind === "chunk" && typeof ev?.chunk === "string") chunks.push(ev.chunk)
      }
    } catch {}
  }

  let info: any = null
  try {
    info = find_usage_info(JSON.parse(chunks.join("")), 0)
  } catch {
    info = null
  }
  if (!info) throw new Error("未在用量页解析到限额数据，请确认该账号已登录 Gemini")

  const windows: UsageWindow[] = []
  for (const pool of info.pools) {
    const meta = POOL_ORDER[String(pool?.poolType ?? "")]
    if (!meta || typeof pool.percentageUsed !== "number") continue
    const used = Math.min(100, Math.max(0, pool.percentageUsed * 100))
    windows.push({
      name: meta.name,
      used,
      display: `${Number(used.toFixed(1))}%`,
      resetsAt: pool.gxu?.windowRefreshesAt ? String(pool.gxu.windowRefreshesAt) : "",
      remaining: pool.remainingCredits != null ? String(pool.remainingCredits) : "",
      aside: meta.aside,
    })
  }
  if (!windows.some((w) => !w.aside)) throw new Error("用量页缺少当前用量与每周限额数据")
  windows.sort((a, b) => {
    const oa = Object.values(POOL_ORDER).find((m) => m.name === a.name)?.order ?? 99
    const ob = Object.values(POOL_ORDER).find((m) => m.name === b.name)?.order ?? 99
    return oa - ob
  })
  return { windows, tier: String(info.subscriptionTier ?? "") }
}
