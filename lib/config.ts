import { readFileSync, existsSync, statSync } from "node:fs"
import { resolve, dirname } from "node:path"
import { fileURLToPath } from "node:url"
import type { Config } from "./types.ts"

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..")

function scalar(v: unknown): unknown {
  const s = String(v).trim()
  if (s === "true") return true
  if (s === "false") return false
  if (s === "null" || s === "~") return null
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s)
  if (s.length > 1 && s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1)
  if (s.length > 1 && s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1)
  if (s.startsWith("[") && s.endsWith("]")) {
    const inner = s.slice(1, -1).trim()
    if (!inner) return []
    return inner.split(",").map((x) => scalar(x))
  }
  return s
}

export function parse_yaml(text: string): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  let key: string | null = null
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\s+#.*$/, "")
    if (!line.trim()) continue
    const item = /^\s*-\s+(.*)$/.exec(line)
    if (item && key) {
      if (!Array.isArray(out[key])) out[key] = []
      ;(out[key] as unknown[]).push(scalar(item[1]))
      continue
    }
    const kv = /^([A-Za-z0-9_.-]+)\s*:\s*(.*)$/.exec(line)
    if (!kv) continue
    key = kv[1]
    out[key] = kv[2] === "" ? null : scalar(kv[2])
  }
  return out
}

const defaults = {
  listen: "0.0.0.0:8318",
  data_dir: "./data",
  db_file: "./data/gemini-web2api.db",
  log_dir: "./logs",
  web_dir: "./web/dist",
  api_keys: [] as unknown[],
  max_retries: 3,
  account_concurrency: 2,
  cooldown_seconds: 60,
  request_timeout_seconds: 600,
  admin_user: "admin",
  admin_password: "gemini2api",
  session_secret: "change-this-secret",
  session_hours: 72,
  refresh_interval_minutes: 0,
  log_keep_days: 14,
  key_default_rpm: 0,
  key_default_daily: 0,
  key_default_concurrency: 0,
  model_aliases: [] as unknown[],
  gemini_cdp_url: "",
  gemini_login_timeout_minutes: 8,
}

function parse_aliases(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  const list = Array.isArray(raw) ? raw : []
  for (const item of list) {
    const text = String(item ?? "")
    const idx = text.indexOf(":")
    if (idx <= 0) continue
    const from = text.slice(0, idx).trim()
    const to = text.slice(idx + 1).trim()
    if (from && to) out[from] = to
  }
  return out
}

function usable_file(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isFile()
  } catch {
    return false
  }
}

export function load_config(path = resolve(ROOT, "config.yaml")): Config {
  let raw: Record<string, unknown> = {}
  let warning = ""
  if (usable_file(path)) {
    raw = parse_yaml(readFileSync(path, "utf8"))
  } else {
    const bak = path + ".bak"
    if (usable_file(bak)) {
      raw = parse_yaml(readFileSync(bak, "utf8"))
      warning = `${path} is not a file; using ${bak}`
    } else {
      warning = `${path} is missing; using built-in defaults`
    }
  }
  const cfg = { ...defaults, ...raw } as Record<string, any>
  cfg.config_warning = warning
  cfg.data_dir = resolve(ROOT, cfg.data_dir)
  cfg.db_file = resolve(ROOT, cfg.db_file)
  cfg.log_dir = resolve(ROOT, cfg.log_dir)
  cfg.web_dir = resolve(ROOT, cfg.web_dir)
  cfg.api_keys = Array.isArray(cfg.api_keys) ? cfg.api_keys.map(String).filter(Boolean) : []
  cfg.model_aliases = parse_aliases(cfg.model_aliases)
  cfg.max_retries = Math.max(1, Number(cfg.max_retries) || 1)
  cfg.account_concurrency = Math.min(20, Math.max(1, Number(cfg.account_concurrency) || 2))
  cfg.cooldown_seconds = Math.max(0, Number(cfg.cooldown_seconds) || 0)
  cfg.request_timeout_seconds = Math.max(1, Number(cfg.request_timeout_seconds) || 600)
  cfg.session_hours = Math.max(1, Number(cfg.session_hours) || 72)
  cfg.refresh_interval_minutes = Math.max(0, Number(cfg.refresh_interval_minutes) || 0)
  cfg.log_keep_days = Math.max(1, Number(cfg.log_keep_days) || 14)
  cfg.key_default_rpm = Math.max(0, Number(cfg.key_default_rpm) || 0)
  cfg.key_default_daily = Math.max(0, Number(cfg.key_default_daily) || 0)
  cfg.key_default_concurrency = Math.max(0, Number(cfg.key_default_concurrency) || 0)
  cfg.gemini_cdp_url = String(cfg.gemini_cdp_url ?? "").trim()
  cfg.gemini_login_timeout_minutes = Math.min(60, Math.max(1, Number(cfg.gemini_login_timeout_minutes) || 8))
  if (process.env.LISTEN) cfg.listen = process.env.LISTEN
  if (process.env.GEMINI_WEB_BROWSER_CDP) cfg.gemini_cdp_url = process.env.GEMINI_WEB_BROWSER_CDP
  if (process.env.ADMIN_PASSWORD) cfg.admin_password = process.env.ADMIN_PASSWORD
  if (process.env.SESSION_SECRET) cfg.session_secret = process.env.SESSION_SECRET
  const idx = String(cfg.listen).lastIndexOf(":")
  cfg.host = idx > 0 ? String(cfg.listen).slice(0, idx) : "0.0.0.0"
  cfg.port = Number(idx > 0 ? String(cfg.listen).slice(idx + 1) : cfg.listen) || 8317
  return cfg as Config
}