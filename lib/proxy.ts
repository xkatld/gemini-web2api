import { once } from "node:events"
import { createHash } from "node:crypto"
import { candidates, cooldown_until, is_expired_message } from "./pool.ts"
import { MODEL_POLICY, base_model_catalog } from "./model_policy.ts"
import { record_model_cache, record_model_refresh } from "./cache_metrics.ts"
import type { Account, Ctx, KeyLike, LogEntry, Req, Res } from "./types.ts"

const SKIP_HEADERS = new Set([
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
  "keep-alive",
  "upgrade",
  "te",
  "trailer",
  "proxy-connection",
  "accept-encoding",
  "authorization",
  "x-api-key",
  "cookie",
])

const RESPONSE_SKIP = new Set([
  "content-encoding",
  "content-length",
  "transfer-encoding",
  "connection",
  "keep-alive",
  "x-magpie-sign-in",
])

const ERROR_TYPES: Record<number, string> = {
  400: "invalid_request_error",
  401: "authentication_error",
  402: "billing_error",
  403: "permission_error",
  404: "not_found_error",
  413: "request_too_large",
  429: "rate_limit_error",
  500: "server_error",
  503: "service_unavailable",
  504: "timeout",
}

export function error_type(status: number): string {
  return ERROR_TYPES[status] ?? "api_error"
}

export function error_body(status: number, type: string | null, message: unknown) {
  return { error: { message: String(message ?? ""), type: type ?? error_type(status), code: type ?? error_type(status) } }
}

export function send_json(res: Res, status: number, data: unknown) {
  if (res.headersSent) return res.end()
  const text = JSON.stringify(data)
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(text) })
  res.end(text)
}

export function read_body(req: Req, limit = 64 * 1024 * 1024): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on("data", (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error("request body too large"))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on("end", () => resolve(Buffer.concat(chunks)))
    req.on("error", reject)
  })
}

export function request_secret(req: Req): string {
  const direct = req.headers["x-api-key"]
  const bearer = String(req.headers["authorization"] ?? "").replace(/^Bearer\s+/i, "")
  return String(direct ?? bearer ?? "").trim()
}

export function resolve_key(ctx: Ctx, req: Req): KeyLike | null {
  const secret = request_secret(req)
  if (!secret) return null
  if (ctx.config.api_keys.includes(secret)) {
    return { id: "config", name: "config", key: secret, enabled: true, models: [], rpm: 0, daily_limit: 0, concurrency: 0 }
  }
  return ctx.keys.find(secret)
}

function affinity_of(req: Req, key: KeyLike, parsed: any): string {
  const h = req.headers
  const direct = h["x-magpie-conversation"] || h["x-magpie-session"] || h["x-opencode-session"]
  if (direct) return String(direct)
  const user_id = parsed?.metadata?.user_id
  if (typeof user_id === "string" && user_id) return user_id
  const first = Array.isArray(parsed?.messages) ? parsed.messages.find((m: any) => m?.role === "user") : null
  const text = typeof first?.content === "string"
    ? first.content
    : Array.isArray(first?.content)
      ? first.content.map((c: any) => (typeof c === "string" ? c : c?.text ?? "")).join("")
      : ""
  if (!text) return String(key.id ?? "")
  return `${key.id ?? ""}:${createHash("sha1").update(text.slice(0, 4000)).digest("hex").slice(0, 16)}`
}

function upstream_headers(req: Req): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(req.headers)) {
    if (SKIP_HEADERS.has(name)) continue
    if (value === undefined) continue
    headers[name] = Array.isArray(value) ? value.join(", ") : String(value)
  }
  headers["content-type"] = "application/json"
  return headers
}

function error_message(text: unknown, status: number): string {
  const raw = String(text ?? "").trim()
  try {
    const parsed = JSON.parse(raw)
    if (parsed?.error?.message) return String(parsed.error.message)
    if (parsed?.message) return String(parsed.message)
  } catch {}
  return raw || `upstream answered ${status}`
}

function retry_after_ms(headers: Headers): number {
  const value = headers.get("retry-after")
  if (!value) return 0
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000
  const at = Date.parse(value)
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : 0
}

function extract_usage(text: string) {
  let input_tokens = 0
  let output_tokens = 0
  const input = /"prompt_tokens":\s*(\d+)/g
  const output = /"completion_tokens":\s*(\d+)/g
  for (const m of text.matchAll(input)) input_tokens = Math.max(input_tokens, Number(m[1]))
  for (const m of text.matchAll(output)) output_tokens = Math.max(output_tokens, Number(m[1]))
  return { input_tokens, output_tokens }
}

type RecordEntry = {
  key_id: string
  key_name: string
  account_id: string
  account_name?: string
  model: string
  requested_model: string
  status: number
  ok: boolean
  duration_ms: number
  error: string
  input_tokens?: number
  output_tokens?: number
  charge?: boolean
}

function record(ctx: Ctx, entry: RecordEntry) {
  const full: LogEntry = { ts: Date.now(), account_name: "", ...entry }
  ctx.logs.append(full)
  if (full.key_id && full.key_id !== "config") ctx.keys.touch(full.key_id, { ok: full.ok, ts: full.ts })
  ctx.stats.record({
    ok: full.ok,
    model: full.model,
    account_id: full.account_id,
    key_id: full.key_id,
    input_tokens: full.input_tokens ?? 0,
    output_tokens: full.output_tokens ?? 0,
    charge: full.charge !== false,
  })
}

async function call_account(ctx: Ctx, account: Account, headers: Record<string, string>, raw_body: Buffer, signal: AbortSignal): Promise<Response> {
  const auth = ctx.store.auth_of(account.id)
  const loader = await ctx.plugin.auth.loader(async () => ctx.store.auth_of(account.id) ?? auth)
  return ctx.proxies.run_with(account.id, () =>
    loader.fetch("https://gemini-web.invalid/v1/chat/completions", {
      method: "POST",
      headers,
      body: raw_body,
      signal,
    })
  )
}

async function pipe_success(
  ctx: Ctx,
  res: Res,
  response: Response,
  account: Account,
  key: KeyLike,
  model: string,
  requested_model: string,
  started: number,
  controller: AbortController
): Promise<{ ok: boolean; error: string }> {
  const headers: Record<string, string> = {}
  response.headers.forEach((value, name) => {
    if (RESPONSE_SKIP.has(name.toLowerCase())) return
    headers[name] = value
  })
  res.writeHead(response.status, headers)
  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  let sample = ""
  let closed = false
  let finished = false
  let error_text = ""
  const drain_abort = new AbortController()
  const on_close = () => {
    if (closed) return
    closed = true
    drain_abort.abort()
    controller.abort()
    reader.cancel().catch(() => {})
  }
  res.on("close", on_close)
  try {
    while (!closed) {
      const { value, done } = await reader.read()
      if (done) { finished = true; break }
      if (!value || closed) break
      sample += decoder.decode(value, { stream: true })
      if (sample.length > 65536) sample = sample.slice(-65536)
      if (!res.write(Buffer.from(value))) {
        try {
          await once(res, "drain", { signal: drain_abort.signal })
        } catch {
          break
        }
      }
    }
  } catch (e: any) {
    if (!closed && e?.name !== "AbortError") error_text = String(e?.message ?? e)
  } finally {
    res.off("close", on_close)
    drain_abort.abort()
    if (!finished) reader.cancel().catch(() => {})
  }
  sample += decoder.decode()
  if (!res.writableEnded) res.end()
  const ok = finished && !closed
  if (!ok && !error_text) error_text = closed ? "client_disconnected" : "stream_interrupted"
  const usage = extract_usage(sample)
  record(ctx, {
    key_id: key.id,
    key_name: key.name,
    account_id: account.id,
    account_name: account.account_id,
    model,
    requested_model,
    status: ok ? 200 : closed ? 499 : 502,
    ok,
    input_tokens: usage.input_tokens,
    output_tokens: usage.output_tokens,
    duration_ms: Date.now() - started,
    error: error_text,
  })
  return { ok, error: error_text }
}

type Failure = { status: number; message: string; wait_ms?: number; account_id?: string; account_name?: string }

export async function handle_chat(ctx: Ctx, req: Req, res: Res) {
  const started = Date.now()
  const { config, store, log } = ctx
  const key = resolve_key(ctx, req)
  if (!key) {
    record(ctx, { key_id: "", key_name: "", account_id: "", model: "", requested_model: "", status: 401, ok: false, duration_ms: Date.now() - started, error: "invalid api key" })
    return send_json(res, 401, error_body(401, null, "invalid api key"))
  }
  const limit = ctx.limiter.check(key)
  if (!limit.ok) {
    record(ctx, { key_id: key.id, key_name: key.name, account_id: "", model: "", requested_model: "", status: limit.status, ok: false, duration_ms: Date.now() - started, error: limit.message, charge: false })
    return send_json(res, limit.status, error_body(limit.status, null, limit.message))
  }
  ctx.limiter.begin(key)
  let released = false
  let timer: ReturnType<typeof setTimeout> | null = null
  const release = () => {
    if (released) return
    released = true
    if (timer) {
      clearTimeout(timer)
      timer = null
    }
    ctx.limiter.end(key)
  }
  res.on("close", release)
  let raw_body: Buffer
  try {
    raw_body = await read_body(req)
  } catch (e: any) {
    release()
    record(ctx, { key_id: key.id, key_name: key.name, account_id: "", model: "", requested_model: "", status: 413, ok: false, duration_ms: Date.now() - started, error: e.message })
    return send_json(res, 413, error_body(413, null, e.message))
  }
  let parsed: any
  try {
    parsed = JSON.parse(raw_body.toString("utf8"))
  } catch {
    release()
    record(ctx, { key_id: key.id, key_name: key.name, account_id: "", model: "", requested_model: "", status: 400, ok: false, duration_ms: Date.now() - started, error: "请求不是 JSON" })
    return send_json(res, 400, error_body(400, null, "请求不是 JSON"))
  }
  const requested_model = typeof parsed?.model === "string" ? parsed.model : ""
  const model = config.model_aliases[requested_model] ?? requested_model
  if (model !== requested_model) {
    parsed.model = model
    raw_body = Buffer.from(JSON.stringify(parsed))
  }
  if (Array.isArray(key.models) && key.models.length && !key.models.includes(requested_model) && !key.models.includes(model)) {
    release()
    record(ctx, { key_id: key.id, key_name: key.name, account_id: "", model, requested_model, status: 403, ok: false, duration_ms: Date.now() - started, error: "model not allowed for this key" })
    return send_json(res, 403, error_body(403, null, `model ${requested_model} is not allowed for this key`))
  }
  const affinity = affinity_of(req, key, parsed)
  const list = candidates(store, Date.now(), affinity, {
    model,
    inflight_of: (id) => ctx.account_gate.inflight_of(id),
  })
  if (!list.length) {
    release()
    record(ctx, { key_id: key.id, key_name: key.name, account_id: "", model, requested_model, status: 503, ok: false, duration_ms: Date.now() - started, error: "no enabled Gemini account is available" })
    return send_json(res, 503, error_body(503, null, "no enabled Gemini account is available"))
  }
  const controller = new AbortController()
  let timed_out = false
  timer = setTimeout(() => {
    timed_out = true
    controller.abort()
  }, config.request_timeout_seconds * 1000)
  timer.unref?.()
  res.on("close", () => {
    if (!res.writableEnded) controller.abort()
  })
  const headers = upstream_headers(req)
  let last: Failure | null = null
  let budget = config.max_retries
  for (const account of list) {
    if (budget <= 0) break
    budget--
    let release_account: (() => void) | null = null
    try {
      try {
        release_account = await ctx.account_gate.acquire(
          account.id,
          controller.signal,
          Math.min(60000, config.request_timeout_seconds * 1000)
        )
      } catch (e: any) {
        const message = String(e?.message ?? e)
        last = { status: 503, message: message === "aborted" ? "aborted" : message, wait_ms: 0, account_id: account.id, account_name: account.account_id }
        break
      }
      let response: Response
      try {
        response = await call_account(ctx, account, headers, raw_body, controller.signal)
      } catch (e: any) {
        if (e?.name === "AbortError") {
          if (timed_out) {
            last = { status: 504, message: "upstream request timed out", wait_ms: 0, account_id: account.id, account_name: account.account_id }
            break
          }
          release()
          return
        }
        const message = String(e?.message ?? e)
        const status = Number(e?.status) || 502
        last = { status, message, wait_ms: 0, account_id: account.id, account_name: account.account_id }
        const errors = (account.stats?.errors ?? 0) + 1
        if (e?.signIn || status === 401 || is_expired_message(message)) {
          store.apply(account.id, { state: "expired", error: message }, { errors, last_error: message })
        } else {
          store.apply(account.id, { cooldown_until: cooldown_until(config, 0), error: message }, { errors, last_error: message })
        }
        log.warn(`account ${account.account_id} request failed: ${message}`)
        continue
      }
      if (response.status === 200) {
        const outcome = await pipe_success(ctx, res, response, account, key, model, requested_model, started, controller)
        if (outcome.ok) {
          store.apply(account.id, { state: "ok", error: "", cooldown_until: 0 }, { requests: (account.stats?.requests ?? 0) + 1, last_used: Date.now() })
        } else if (outcome.error !== "client_disconnected") {
          store.apply(account.id, null, { errors: (account.stats?.errors ?? 0) + 1, last_error: outcome.error })
        }
        release()
        return
      }
      const text = await response.text()
      const message = error_message(text, response.status)
      const wait_ms = retry_after_ms(response.headers)
      last = { status: response.status, message, wait_ms, account_id: account.id, account_name: account.account_id }
      const errors = (account.stats?.errors ?? 0) + 1
      if (response.status === 404) {
        store.apply(account.id, null, { errors, last_error: message })
        budget++
        continue
      }
      if (response.status === 400 || response.status === 413) {
        store.apply(account.id, null, { errors, last_error: message })
        break
      }
      if (response.status === 401 || is_expired_message(message)) {
        store.apply(account.id, { state: "expired", error: message }, { errors, last_error: message })
      } else {
        store.apply(account.id, { cooldown_until: cooldown_until(config, wait_ms), error: message }, { errors, last_error: message })
      }
      log.warn(`account ${account.account_id} answered ${response.status}: ${message}`)
    } finally {
      if (release_account) release_account()
    }
  }
  release()
  const status = last?.status && last.status !== 401 ? last.status : 503
  record(ctx, {
    key_id: key.id,
    key_name: key.name,
    account_id: last?.account_id ?? "",
    account_name: last?.account_name ?? "",
    model,
    requested_model,
    status,
    ok: false,
    duration_ms: Date.now() - started,
    error: last?.message ?? "all Gemini accounts failed",
  })
  if (res.headersSent) return res.end()
  return send_json(res, status, error_body(status, null, last?.message ?? "all Gemini accounts failed"))
}

let models_cache: { at: number; data: Record<string, any> } | null = null
const MODELS_TTL_MS = 5 * 60_000

export function invalidate_models_cache() {
  models_cache = null
}

export async function models_of(ctx: Ctx, force = false): Promise<Record<string, any>> {
  if (!force && models_cache && Date.now() - models_cache.at < MODELS_TTL_MS) {
    record_model_cache(true)
    return models_cache.data
  }
  record_model_cache(false)
  const started_refresh = Date.now()
  const cfg: any = { provider: {} }
  await ctx.plugin.config(cfg)
  const provider = cfg.provider?.["gemini-web"] ?? { models: {} }
  const list = candidates(ctx.store)
  const results = await Promise.all(list.map((account) =>
    ctx.proxies.run_with(account.id, async () => {
      try {
        const auth = ctx.store.auth_of(account.id)
        return await ctx.plugin.provider.models(provider, { auth, refresh: true })
      } catch {
        return null
      }
    })
  ))
  const live: Record<string, any> = base_model_catalog(provider.models ?? {})
  for (const got of results) {
    for (const [id, meta] of Object.entries(got ?? {})) {
      if (meta && typeof meta === "object") live[id] = meta
    }
  }
  for (const id of MODEL_POLICY.disabled) delete live[id]
  models_cache = { at: Date.now(), data: live }
  record_model_refresh(Date.now() - started_refresh)
  return live
}

export async function handle_models(ctx: Ctx, req: Req, res: Res) {
  const key = resolve_key(ctx, req)
  if (!key) return send_json(res, 401, error_body(401, null, "invalid api key"))
  const models = await models_of(ctx)
  const data = Object.entries(models).map(([id, meta]) => ({
    id,
    object: "model",
    created: 1700000000,
    owned_by: "gemini-web",
    display_name: meta?.name ?? id,
  }))
  send_json(res, 200, { object: "list", data })
}
