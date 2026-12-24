import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { ROOT } from "./config.ts"
import { account_full } from "./pool.ts"
import { parse_google_cookie_groups, verify_google_cookies } from "./cookie_import.ts"
import { fetch_account_usage } from "./usage.ts"
import { check_login, clear_cookie, session_cookie, sign_session } from "./auth.ts"
import { invalidate_models_cache, models_of, send_json } from "./proxy.ts"
import { cache_metrics_view } from "./cache_metrics.ts"
import { public_proxy } from "./proxies.ts"
import type { Account, ApiKey, Ctx, Req, Res } from "./types.ts"

export function plugin_version(): string {
  try {
    const pkg = JSON.parse(readFileSync(resolve(ROOT, "vendor/gemini-web/package.json"), "utf8"))
    return pkg.version ?? ""
  } catch {
    return ""
  }
}

export function public_account(account: Account) {
  const usage = account.usage ?? null
  return {
    id: account.id,
    account_id: account.account_id,
    uid: account.uid ?? "",
    enabled: !!account.enabled,
    state: account.state ?? "ok",
    error: account.error ?? "",
    plan: "",
    region: "",
    login_provider: account.auth?.access === "anonymous" ? "访客" : "Google",
    method: "oauth",
    expires: 0,
    usage,
    usage_at: account.usage_at ?? 0,
    created_at: account.created_at ?? 0,
    updated_at: account.updated_at ?? 0,
    cooldown_until: account.cooldown_until ?? 0,
    full: account_full(account),
    stats: account.stats ?? { requests: 0, errors: 0, last_used: 0, last_error: "" },
  }
}

export function public_key(key: ApiKey) {
  return {
    id: key.id,
    name: key.name,
    key: key.key,
    enabled: !!key.enabled,
    created_at: key.created_at ?? 0,
    last_used_at: key.last_used_at ?? 0,
    rpm: key.rpm ?? 0,
    daily_limit: key.daily_limit ?? 0,
    concurrency: key.concurrency ?? 0,
    models: key.models ?? [],
    requests: key.requests ?? 0,
    errors: key.errors ?? 0,
  }
}

const LOGIN_MAX_FAILS = 5
const LOGIN_WINDOW_MS = 15 * 60_000
const login_failures = new Map<string, { count: number; until: number }>()

export function api_login(ctx: Ctx, req: Req, body: any, res: Res) {
  const ip = String(req?.socket?.remoteAddress ?? "unknown")
  const now = Date.now()
  const entry = login_failures.get(ip)
  if (entry && entry.until > now && entry.count >= LOGIN_MAX_FAILS) {
    return send_json(res, 429, { error: "too many attempts" })
  }
  const username = String(body?.username ?? "")
  const password = String(body?.password ?? "")
  if (!check_login(ctx.config, username, password)) {
    const next = entry && entry.until > now ? entry : { count: 0, until: now + LOGIN_WINDOW_MS }
    next.count += 1
    login_failures.set(ip, next)
    if (login_failures.size > 1000) login_failures.delete(login_failures.keys().next().value!)
    return send_json(res, 401, { error: "invalid username or password" })
  }
  login_failures.delete(ip)
  const token = sign_session(ctx.config, username)
  const text = JSON.stringify({ username, token })
  res.writeHead(200, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(text),
    "set-cookie": session_cookie(token),
  })
  res.end(text)
}

export function api_logout(ctx: Ctx, req: Req, res: Res) {
  const text = JSON.stringify({ ok: true })
  res.writeHead(200, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(text),
    "set-cookie": clear_cookie(),
  })
  res.end(text)
}

export function api_me(ctx: Ctx, req: Req, res: Res) {
  send_json(res, 200, { username: req.session?.u ?? "" })
}

export function api_accounts(ctx: Ctx, query: URLSearchParams, res: Res) {
  const page = Math.max(1, Number(query.get("page")) || 1)
  const page_size = Math.min(200, Math.max(1, Number(query.get("page_size")) || 10))
  const search = String(query.get("search") ?? "").trim().toLowerCase()
  const status = String(query.get("status") ?? "").trim()
  const view = ctx.proxies.binding_view()
  let items: any[] = ctx.store.list().map((a) => ({
    ...public_account(a),
    proxy: view[a.id] ?? null,
  }))
  if (search) items = items.filter((a) => a.account_id.toLowerCase().includes(search) || a.id.toLowerCase().includes(search))
  if (status) items = items.filter((a) => a.state === status)
  const total = items.length
  const start = (page - 1) * page_size
  send_json(res, 200, { items: items.slice(start, start + page_size), total, page, page_size })
}

type SignInState = { state: "idle" | "pending" | "success" | "failed"; error: string; account_id: string; instructions: string; url: string }

let signin: SignInState = { state: "idle", error: "", account_id: "", instructions: "", url: "" }
let signin_abort: AbortController | null = null

export function api_signin_status(_ctx: Ctx, _req: Req, res: Res) {
  send_json(res, 200, signin)
}

export async function api_signin_start(ctx: Ctx, body: any, res: Res) {
  if (signin.state === "pending") return send_json(res, 409, { error: "登录进行中" })
  const method = ctx.plugin?.auth?.methods?.[0]
  if (!method) return send_json(res, 500, { error: "插件没有可用的登录方式" })
  let started: any
  try {
    started = await method.authorize({ browser: body?.browser })
  } catch (e: any) {
    return send_json(res, 500, { error: String(e?.message ?? e) })
  }
  const controller = new AbortController()
  signin_abort = controller
  signin = { state: "pending", error: "", account_id: "", instructions: String(started?.instructions ?? ""), url: String(started?.url ?? "") }
  ;(async () => {
    try {
      const result = await started.callback(undefined, { signal: controller.signal })
      if (result?.type === "success") {
        const account = ctx.store.upsert(result)
        signin = { state: "success", error: "", account_id: account.account_id, instructions: "", url: "" }
      } else {
        signin = { state: "failed", error: String(result?.error ?? "登录失败"), account_id: "", instructions: "", url: "" }
      }
    } catch (e: any) {
      signin = { state: "failed", error: String(e?.message ?? e), account_id: "", instructions: "", url: "" }
    } finally {
      signin_abort = null
    }
  })()
  send_json(res, 200, signin)
}

export function api_signin_cancel(_ctx: Ctx, _req: Req, res: Res) {
  try {
    signin_abort?.abort()
  } catch {}
  signin_abort = null
  if (signin.state === "pending") signin = { state: "idle", error: "", account_id: "", instructions: "", url: "" }
  send_json(res, 200, { ok: true })
}

export async function api_guest(ctx: Ctx, res: Res) {
  const method = ctx.plugin?.auth?.methods?.[1]
  if (!method) return send_json(res, 500, { error: "插件没有访客模式" })
  try {
    const started = await method.authorize({})
    const result = await started.callback(undefined, {})
    if (result?.type !== "success") return send_json(res, 400, { error: String(result?.error ?? "访客登录失败") })
    const account = ctx.store.upsert(result)
    invalidate_models_cache()
    send_json(res, 200, { account: public_account(account) })
  } catch (e: any) {
    send_json(res, 500, { error: String(e?.message ?? e) })
  }
}

export async function api_account_cookie_import(ctx: Ctx, body: any, res: Res) {
  const proxy_id = String(body?.proxy_id ?? "").trim()
  const proxy_record = proxy_id ? ctx.proxies.get(proxy_id) : null
  if (proxy_id && !proxy_record?.ok) return send_json(res, 400, { error: "所选代理不可用，请先在代理页面测试代理" })
  try {
    const groups = parse_google_cookie_groups(String(body?.cookies ?? ""))
    const verified_by_id = new Map<string, { authuser: number; account_id: string; cookies: Record<string, string> }>()
    for (const group of groups) {
      const verified = await verify_google_cookies(group, proxy_record?.url ?? "")
      for (const item of verified) verified_by_id.set(item.account_id.toLowerCase(), item)
    }
    const items = Array.from(verified_by_id.values()).map((item) => {
      const account = ctx.store.upsert({
        type: "oauth",
        access: JSON.stringify({ cookies: item.cookies }),
        refresh: "",
        expires: 0,
        accountId: item.account_id,
        name: item.account_id,
        metadata: { authuser: item.authuser },
      })
      if (proxy_record?.ok) ctx.proxies.bindings.set(account.id, proxy_record.id)
      invalidate_models_cache()
      return public_account(account)
    })
    if (!items.length) return send_json(res, 400, { error: "未识别到可导入的账号" })
    send_json(res, 200, { items, count: items.length, account: items[0] })
  } catch (e: any) {
    send_json(res, 400, { error: String(e?.message ?? e) })
  }
}

export async function api_account_usage(ctx: Ctx, id: string, res: Res) {
  const account = ctx.store.get(id)
  if (!account) return send_json(res, 404, { error: "account not found" })
  if (String(account.auth?.access ?? "") === "anonymous") return send_json(res, 400, { error: "访客账号无登录用量" })
  try {
    const usage = await ctx.proxies.run_with(account.id, () => fetch_account_usage(account))
    const updated = ctx.store.apply(id, { usage, usage_at: Date.now() })
    send_json(res, 200, { account: updated ? public_account(updated) : null })
  } catch (e: any) {
    send_json(res, 400, { error: String(e?.message ?? e) })
  }
}

export async function api_accounts_usage(ctx: Ctx, res: Res) {
  const list = ctx.store.list().filter((a) => a.auth?.access && a.auth.access !== "anonymous")
  let cursor = 0, ok = 0, failed = 0
  const errors: Array<{ account_id: string; error: string }> = []
  const worker = async () => {
    while (cursor < list.length) {
      const account = list[cursor++]
      try {
        const usage = await ctx.proxies.run_with(account.id, () => fetch_account_usage(account))
        ctx.store.apply(account.id, { usage, usage_at: Date.now() })
        ok++
      } catch (e: any) {
        failed++
        errors.push({ account_id: account.account_id, error: String(e?.message ?? e) })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, list.length) }, () => worker()))
  send_json(res, 200, { total: list.length, ok, failed, errors })
}

export function api_account_patch(ctx: Ctx, id: string, body: any, res: Res) {
  const account = ctx.store.get(id)
  if (!account) return send_json(res, 404, { error: "account not found" })
  const patch: Partial<Account> = {}
  if (typeof body?.enabled === "boolean") patch.enabled = body.enabled
  if (typeof body?.reset === "boolean" && body.reset) {
    patch.state = "ok"
    patch.error = ""
    patch.cooldown_until = 0
  }
  const next = ctx.store.patch(id, patch)
  send_json(res, 200, { account: next ? public_account(next) : null })
}

export function api_account_delete(ctx: Ctx, id: string, res: Res) {
  const removed = ctx.store.remove(id)
  invalidate_models_cache()
  if (!removed) return send_json(res, 404, { error: "account not found" })
  send_json(res, 200, { ok: true })
}

export function api_keys(ctx: Ctx, query: URLSearchParams, res: Res) {
  const page = Math.max(1, Number(query.get("page")) || 1)
  const page_size = Math.min(200, Math.max(1, Number(query.get("page_size")) || 10))
  const search = String(query.get("search") ?? "").trim().toLowerCase()
  let items = ctx.keys.list().map(public_key)
  if (search) items = items.filter((k) => k.name.toLowerCase().includes(search) || k.key.toLowerCase().includes(search))
  const total = items.length
  const start = (page - 1) * page_size
  send_json(res, 200, { items: items.slice(start, start + page_size), total, page, page_size })
}

export function api_key_create(ctx: Ctx, body: any, res: Res) {
  const record = ctx.keys.create({
    name: body?.name,
    rpm: body?.rpm,
    daily_limit: body?.daily_limit,
    concurrency: body?.concurrency,
    models: body?.models,
  })
  send_json(res, 200, { key: public_key(record) })
}

export function api_key_patch(ctx: Ctx, id: string, body: any, res: Res) {
  const record = ctx.keys.patch(id, body ?? {})
  if (!record) return send_json(res, 404, { error: "key not found" })
  send_json(res, 200, { key: public_key(record) })
}

export function api_key_rotate(ctx: Ctx, id: string, res: Res) {
  const record = ctx.keys.rotate(id)
  if (!record) return send_json(res, 404, { error: "key not found" })
  send_json(res, 200, { key: public_key(record) })
}

export function api_key_delete(ctx: Ctx, id: string, res: Res) {
  const removed = ctx.keys.remove(id)
  if (!removed) return send_json(res, 404, { error: "key not found" })
  send_json(res, 200, { ok: true })
}

export function api_logs(ctx: Ctx, query: URLSearchParams, res: Res) {
  const page = Math.max(1, Number(query.get("page")) || 1)
  const page_size = Math.min(200, Math.max(1, Number(query.get("page_size")) || 20))
  const data = ctx.logs.query({
    page,
    page_size,
    status: String(query.get("status") ?? ""),
    model: String(query.get("model") ?? ""),
    account: String(query.get("account") ?? ""),
    key_id: String(query.get("key_id") ?? ""),
    search: String(query.get("search") ?? ""),
  })
  send_json(res, 200, data)
}

export function api_logs_clear(ctx: Ctx, res: Res) {
  ctx.logs.clear()
  send_json(res, 200, { ok: true })
}

export function api_overview(ctx: Ctx, res: Res) {
  const accounts = ctx.store.list()
  const now = Date.now()
  const stats = ctx.stats.overview()
  const keys = ctx.keys.list()
  send_json(res, 200, {
    accounts: {
      total: accounts.length,
      enabled: accounts.filter((a) => a.enabled).length,
      ok: accounts.filter((a) => a.state === "ok" && a.enabled).length,
      expired: accounts.filter((a) => a.state === "expired").length,
      cooling: accounts.filter((a) => (a.cooldown_until ?? 0) > now).length,
      full: accounts.filter((a) => account_full(a)).length,
    },
    keys: {
      total: keys.length,
      enabled: keys.filter((k) => k.enabled).length,
    },
    stats: {
      total: stats.total,
      ok: stats.ok,
      errors: stats.errors,
      input_tokens: stats.input_tokens,
      output_tokens: stats.output_tokens,
      days: stats.days,
      models: stats.models,
    },
    plugin_version: plugin_version(),
    listen: ctx.config.listen,
    api_keys: ctx.config.api_keys.length,
    started_at: stats.started_at,
    cache: cache_metrics_view(),
  })
}

export async function api_models(ctx: Ctx, res: Res, refresh = false) {
  const models = await models_of(ctx, refresh)
  const items = Object.entries(models).map(([id, meta]: [string, any]) => ({
    id,
    name: meta?.name ?? id,
    context: meta?.limit?.context ?? 0,
    output: meta?.limit?.output ?? 0,
    reasoning: !!(meta?.reasoning ?? meta?.capabilities?.reasoning),
    attachment: !!(meta?.attachment ?? meta?.capabilities?.attachment),
    rate: meta?.rate ?? null,
    variants: Object.keys(meta?.variants ?? {}),
  }))
  send_json(res, 200, { items })
}

export function api_stats(ctx: Ctx, query: URLSearchParams, res: Res) {
  const days = Math.min(90, Math.max(1, Number(query.get("days")) || 14))
  send_json(res, 200, ctx.stats.overview(days))
}

export function api_config_view(ctx: Ctx, res: Res) {
  send_json(res, 200, {
    listen: ctx.config.listen,
    admin_user: ctx.config.admin_user,
    max_retries: ctx.config.max_retries,
    cooldown_seconds: ctx.config.cooldown_seconds,
    gemini_cdp_url: ctx.config.gemini_cdp_url,
    gemini_login_timeout_minutes: ctx.config.gemini_login_timeout_minutes,
    log_keep_days: ctx.config.log_keep_days,
    key_default_rpm: ctx.config.key_default_rpm,
    key_default_daily: ctx.config.key_default_daily,
    key_default_concurrency: ctx.config.key_default_concurrency,
    model_aliases: ctx.config.model_aliases,
    plugin_version: plugin_version(),
  })
}

function proxy_counts(ctx: Ctx): Map<string, number> {
  const counts = new Map<string, number>()
  for (const info of Object.values(ctx.proxies.binding_view())) {
    counts.set(info.proxy_id, (counts.get(info.proxy_id) ?? 0) + 1)
  }
  return counts
}

export function api_proxies(ctx: Ctx, res: Res) {
  const counts = proxy_counts(ctx)
  send_json(res, 200, {
    items: ctx.proxies.list().map((p) => public_proxy(p, counts.get(p.id) ?? 0)),
  })
}

export function api_proxies_add(ctx: Ctx, body: any, res: Res) {
  const { added, invalid } = ctx.proxies.add(body?.text ?? "")
  const counts = proxy_counts(ctx)
  send_json(res, 200, {
    added: added.map((p) => public_proxy(p, counts.get(p.id) ?? 0)),
    invalid,
  })
}

export function api_proxy_delete(ctx: Ctx, id: string, res: Res) {
  const removed = ctx.proxies.remove(id)
  if (!removed) return send_json(res, 404, { error: "proxy not found" })
  ctx.proxies.rebind(ctx.store)
  send_json(res, 200, { ok: true })
}

export async function api_proxies_test(ctx: Ctx, res: Res) {
  await ctx.proxies.test_all()
  ctx.proxies.rebind(ctx.store)
  const counts = proxy_counts(ctx)
  send_json(res, 200, {
    items: ctx.proxies.list().map((p) => public_proxy(p, counts.get(p.id) ?? 0)),
  })
}

export async function api_proxy_test(ctx: Ctx, id: string, res: Res) {
  const record = ctx.proxies.get(id)
  if (!record) return send_json(res, 404, { error: "proxy not found" })
  await ctx.proxies.test_one(record)
  ctx.proxies.rebind(ctx.store)
  const counts = proxy_counts(ctx)
  send_json(res, 200, { proxy: public_proxy(record, counts.get(record.id) ?? 0) })
}

export function api_admin_view(ctx: Ctx, res: Res) {
  send_json(res, 200, {
    username: ctx.config.admin_user,
    session_hours: ctx.config.session_hours,
  })
}

export function api_admin_update(ctx: Ctx, body: any, res: Res) {
  const username = String(body?.username ?? "").trim()
  const password = String(body?.password ?? "")
  const hours = Number(body?.session_hours)
  if (!username) return send_json(res, 400, { error: "username required" })
  if (password && password.length < 6) return send_json(res, 400, { error: "password must be at least 6 characters" })
  if (!Number.isFinite(hours) || hours < 1 || hours > 720) return send_json(res, 400, { error: "session_hours must be between 1 and 720" })
  const session_hours = Math.floor(hours)
  ctx.settings.set("admin_user", username)
  ctx.config.admin_user = username
  ctx.settings.set("session_hours", String(session_hours))
  ctx.config.session_hours = session_hours
  if (password) {
    ctx.settings.set("admin_password", password)
    ctx.config.admin_password = password
    const text = JSON.stringify({ ok: true, relogin: true })
    res.writeHead(200, {
      "content-type": "application/json; charset=utf-8",
      "content-length": Buffer.byteLength(text),
      "set-cookie": clear_cookie(),
    })
    res.end(text)
    return
  }
  send_json(res, 200, { ok: true, relogin: false })
}