import { createHash } from "node:crypto"

const ROTATE_URL = "https://accounts.google.com/RotateCookies"

export const SYNC_COOKIE_NAMES = new Set([
  "__Secure-1PSIDTS",
  "__Secure-3PSIDTS",
  "__Secure-1PSIDCC",
  "__Secure-3PSIDCC",
  "__Secure-1PSIDRTS",
  "__Secure-3PSIDRTS",
  "SIDCC",
])

function header_get(headers: any, name: string): string {
  if (!headers) return ""
  if (typeof headers.get === "function") return String(headers.get(name) ?? "")
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === name.toLowerCase()) return String(v ?? "")
  }
  return ""
}

function header_set(headers: any, name: string, value: string): Record<string, any> {
  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    const next = new Headers(headers)
    next.set(name, value)
    return next as any
  }
  const out: Record<string, any> = { ...(headers ?? {}) }
  for (const k of Object.keys(out)) if (k.toLowerCase() === name.toLowerCase()) delete out[k]
  out[name.toLowerCase()] = value
  return out
}

function parse_cookie_header(raw: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const part of String(raw ?? "").split(";")) {
    const idx = part.indexOf("=")
    if (idx <= 0) continue
    map.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim())
  }
  return map
}

function serialize_cookie_map(map: Map<string, string>): string {
  return Array.from(map.entries()).map(([k, v]) => `${k}=${v}`).join("; ")
}

function group_key_of(cookie_header: string): string {
  const psid = parse_cookie_header(cookie_header).get("__Secure-1PSID") ?? ""
  return psid ? createHash("sha256").update(psid).digest("hex").slice(0, 16) : ""
}

export function create_cookie_sync(fetch_impl: (input: any, init?: any) => Promise<Response>) {
  const rotating = new Map<string, Promise<Response>>()
  const latest = new Map<string, Record<string, string>>()

  const apply_latest = (init: any, group_key: string): any => {
    const saved = group_key ? latest.get(group_key) : null
    if (!saved || !Object.keys(saved).length) return init
    const cookies = parse_cookie_header(header_get(init?.headers, "cookie"))
    for (const [k, v] of Object.entries(saved)) cookies.set(k, v)
    return { ...(init ?? {}), headers: header_set(init?.headers, "cookie", serialize_cookie_map(cookies)) }
  }

  const track_response = (res: Response, group_key: string): Response => {
    if (!group_key || typeof res.headers?.getSetCookie !== "function") return res
    const list = res.headers.getSetCookie()
    if (!list.length) return res
    const bucket = latest.get(group_key) ?? {}
    for (const line of list) {
      const pair = String(line).split(";")[0]
      const idx = pair.indexOf("=")
      if (idx <= 0) continue
      const name = pair.slice(0, idx).trim()
      const value = pair.slice(idx + 1).trim()
      if (!SYNC_COOKIE_NAMES.has(name)) continue
      if (value) bucket[name] = value
      else delete bucket[name]
    }
    if (Object.keys(bucket).length) latest.set(group_key, bucket)
    return res
  }

  return async (input: any, init: any = {}) => {
    const raw_url = input instanceof Request ? input.url : String(input?.url ?? input)
    const raw_cookie = header_get(init?.headers, "cookie") || (input instanceof Request ? input.headers.get("cookie") ?? "" : "")
    const group_key = group_key_of(raw_cookie)
    const patched_init = apply_latest(init, group_key)
    if (raw_url.split("?")[0] !== ROTATE_URL || !group_key) {
      const res = await fetch_impl(input, patched_init)
      return track_response(res, group_key)
    }
    let task = rotating.get(group_key)
    if (!task) {
      task = fetch_impl(input, patched_init).then((res) => track_response(res, group_key))
      rotating.set(group_key, task)
      const clean = () => { if (rotating.get(group_key) === task) rotating.delete(group_key) }
      task.then(clean, clean)
    }
    const shared = await task
    return shared.clone()
  }
}
