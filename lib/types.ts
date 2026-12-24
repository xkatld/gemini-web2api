import type { IncomingMessage, ServerResponse } from "node:http"
import type { Store } from "./store.ts"
import type { Keys } from "./keys.ts"
import type { Stats } from "./stats.ts"
import type { RequestLogs } from "./logs.ts"
import type { Proxies } from "./proxies.ts"
import type { Settings } from "./settings.ts"
import type { RateLimiter } from "./ratelimit.ts"
import type { AccountGate } from "./account_gate.ts"

export type Config = {
  listen: string
  host: string
  port: number
  data_dir: string
  db_file: string
  log_dir: string
  web_dir: string
  api_keys: string[]
  max_retries: number
  account_concurrency: number
  cooldown_seconds: number
  request_timeout_seconds: number
  admin_user: string
  admin_password: string
  session_secret: string
  session_hours: number
  refresh_interval_minutes: number
  log_keep_days: number
  key_default_rpm: number
  key_default_daily: number
  key_default_concurrency: number
  model_aliases: Record<string, string>
  gemini_cdp_url: string
  gemini_login_timeout_minutes: number
  config_warning: string
}

export type Logger = {
  info: (m: string) => void
  warn: (m: string) => void
  error: (m: string) => void
}

export type AccountStats = {
  requests: number
  errors: number
  last_used: number
  last_error: string
}

export type AccountAuth = Record<string, any>

export type UsageWindow = {
  name?: string
  used?: number
  display?: string
  aside?: boolean
  [key: string]: any
}

export type AccountUsage = {
  plan?: string
  windows?: UsageWindow[]
  [key: string]: any
}

export type Account = {
  id: string
  account_id: string
  uid: string
  enabled: boolean
  auth: AccountAuth
  state: string
  cooldown_until: number
  error: string
  usage: AccountUsage | null
  usage_at: number
  created_at: number
  updated_at: number
  stats: AccountStats
}

export type ApiKey = {
  id: string
  name: string
  key: string
  enabled: boolean
  created_at: number
  last_used_at: number
  rpm: number
  daily_limit: number
  concurrency: number
  models: string[]
  requests: number
  errors: number
}

export type ProxyRecord = {
  id: string
  url: string
  ok: boolean
  latency_ms: number
  error: string
  tested_at: number
  created_at: number
}

export type LogEntry = {
  ts: number
  key_id: string
  key_name: string
  account_id: string
  account_name: string
  model: string
  requested_model: string
  status: number
  ok: boolean
  input_tokens?: number
  output_tokens?: number
  duration_ms: number
  error: string
  charge?: boolean
}

export type SessionPayload = {
  u: string
  exp: number
}

export type Req = IncomingMessage & { session?: SessionPayload | null }

export type Res = ServerResponse

export type Ctx = {
  config: Config
  log: Logger
  store: Store
  stats: Stats
  keys: Keys
  logs: RequestLogs
  limiter: RateLimiter
  account_gate: AccountGate
  plugin: any
  proxies: Proxies
  settings: Settings
}

export type KeyLike = Pick<ApiKey, "id" | "name" | "key" | "enabled" | "models" | "rpm" | "daily_limit" | "concurrency">
