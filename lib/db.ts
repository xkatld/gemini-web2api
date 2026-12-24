import { Database } from "bun:sqlite"
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs"
import { dirname, join } from "node:path"
import type { Config } from "./types.ts"

const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL DEFAULT '',
  uid TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  state TEXT NOT NULL DEFAULT 'ok',
  cooldown_until INTEGER NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '',
  usage_json TEXT,
  usage_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0,
  auth_json TEXT NOT NULL DEFAULT '{}',
  stats_requests INTEGER NOT NULL DEFAULT 0,
  stats_errors INTEGER NOT NULL DEFAULT 0,
  stats_last_used INTEGER NOT NULL DEFAULT 0,
  stats_last_error TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  key TEXT NOT NULL UNIQUE,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT 0,
  last_used_at INTEGER NOT NULL DEFAULT 0,
  rpm INTEGER NOT NULL DEFAULT 0,
  daily_limit INTEGER NOT NULL DEFAULT 0,
  concurrency INTEGER NOT NULL DEFAULT 0,
  models_json TEXT NOT NULL DEFAULT '[]',
  requests INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS proxies (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  ok INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '',
  tested_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS stats_totals (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  started_at INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS stats_days (
  day TEXT PRIMARY KEY,
  total INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS stats_models (
  model TEXT PRIMARY KEY,
  total INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS stats_accounts (
  account_id TEXT PRIMARY KEY,
  total INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS stats_keys (
  key_id TEXT PRIMARY KEY,
  total INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 0,
  errors INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS stats_day_keys (
  day TEXT NOT NULL,
  key_id TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, key_id)
);
CREATE TABLE IF NOT EXISTS request_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  key_id TEXT NOT NULL DEFAULT '',
  key_name TEXT NOT NULL DEFAULT '',
  account_id TEXT NOT NULL DEFAULT '',
  account_name TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  requested_model TEXT NOT NULL DEFAULT '',
  status INTEGER NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 0,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  error TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_logs_ts ON request_logs (ts);
CREATE INDEX IF NOT EXISTS idx_logs_ok ON request_logs (ok);
CREATE INDEX IF NOT EXISTS idx_logs_model ON request_logs (model);
CREATE INDEX IF NOT EXISTS idx_logs_account ON request_logs (account_id);
CREATE INDEX IF NOT EXISTS idx_logs_key ON request_logs (key_id);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`

export function open_db(file: string): Database {
  mkdirSync(dirname(file), { recursive: true })
  const db = new Database(file)
  db.exec("PRAGMA journal_mode = WAL")
  db.exec("PRAGMA synchronous = NORMAL")
  db.exec("PRAGMA busy_timeout = 5000")
  db.exec(SCHEMA)
  return db
}

function count(db: Database, table: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n
}

function read_json(file: string): any {
  try {
    return JSON.parse(readFileSync(file, "utf8"))
  } catch {
    return null
  }
}

function tx(db: Database, fn: () => void) {
  db.exec("BEGIN")
  try {
    fn()
    db.exec("COMMIT")
  } catch (e) {
    db.exec("ROLLBACK")
    throw e
  }
}

export function migrate_from_files(db: Database, config: Config): string[] {
  const data_dir = config.data_dir
  const done: string[] = []

  if (count(db, "accounts") === 0) {
    const file = join(data_dir, "accounts.json")
    if (existsSync(file)) {
      const raw = read_json(file)
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.accounts) ? raw.accounts : []
      const insert = db.prepare(
        `INSERT OR REPLACE INTO accounts (id, account_id, uid, enabled, state, cooldown_until, error, usage_json, usage_at, created_at, updated_at, auth_json, stats_requests, stats_errors, stats_last_used, stats_last_error)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      tx(db, () => {
        for (const a of list) {
          if (!a?.id) continue
          const stats = a.stats ?? {}
          insert.run(
            String(a.id),
            String(a.account_id ?? ""),
            String(a.uid ?? ""),
            a.enabled ? 1 : 0,
            String(a.state ?? "ok"),
            Number(a.cooldown_until) || 0,
            String(a.error ?? ""),
            a.usage == null ? null : JSON.stringify(a.usage),
            Number(a.usage_at) || 0,
            Number(a.created_at) || 0,
            Number(a.updated_at) || 0,
            JSON.stringify(a.auth ?? {}),
            Number(stats.requests) || 0,
            Number(stats.errors) || 0,
            Number(stats.last_used) || 0,
            String(stats.last_error ?? "")
          )
        }
      })
      done.push(`accounts ${list.length}`)
    }
  }

  if (count(db, "keys") === 0) {
    const file = join(data_dir, "keys.json")
    if (existsSync(file)) {
      const raw = read_json(file)
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.keys) ? raw.keys : []
      const insert = db.prepare(
        `INSERT OR REPLACE INTO keys (id, name, key, enabled, created_at, last_used_at, rpm, daily_limit, concurrency, models_json, requests, errors)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      tx(db, () => {
        for (const k of list) {
          if (!k?.id || !k?.key) continue
          insert.run(
            String(k.id),
            String(k.name ?? ""),
            String(k.key),
            k.enabled ? 1 : 0,
            Number(k.created_at) || 0,
            Number(k.last_used_at) || 0,
            Number(k.rpm) || 0,
            Number(k.daily_limit) || 0,
            Number(k.concurrency) || 0,
            JSON.stringify(Array.isArray(k.models) ? k.models : []),
            Number(k.requests) || 0,
            Number(k.errors) || 0
          )
        }
      })
      done.push(`keys ${list.length}`)
    }
  }

  if (count(db, "proxies") === 0) {
    const file = join(data_dir, "proxies.json")
    if (existsSync(file)) {
      const raw = read_json(file)
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.proxies) ? raw.proxies : []
      const insert = db.prepare(
        `INSERT OR REPLACE INTO proxies (id, url, ok, latency_ms, error, tested_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      tx(db, () => {
        for (const p of list) {
          if (!p?.id || !p?.url) continue
          insert.run(
            String(p.id),
            String(p.url),
            p.ok ? 1 : 0,
            Number(p.latency_ms) || 0,
            String(p.error ?? ""),
            Number(p.tested_at) || 0,
            Number(p.created_at) || 0
          )
        }
      })
      done.push(`proxies ${list.length}`)
    }
  }

  if (count(db, "stats_totals") === 0) {
    const file = join(data_dir, "stats.json")
    if (existsSync(file)) {
      const raw = read_json(file)
      if (raw) {
        const total = (b: any) => [Number(b?.total) || 0, Number(b?.ok) || 0, Number(b?.errors) || 0, Number(b?.input_tokens) || 0, Number(b?.output_tokens) || 0]
        tx(db, () => {
          db.prepare(
            `INSERT OR REPLACE INTO stats_totals (id, started_at, total, ok, errors, input_tokens, output_tokens)
             VALUES (1, ?, ?, ?, ?, ?, ?)`
          ).run(Number(raw.started_at) || Date.now(), ...total(raw))
          const day = db.prepare(
            `INSERT OR REPLACE INTO stats_days (day, total, ok, errors, input_tokens, output_tokens) VALUES (?, ?, ?, ?, ?, ?)`
          )
          for (const [k, b] of Object.entries(raw.days ?? {})) day.run(k, ...total(b))
          const model = db.prepare(
            `INSERT OR REPLACE INTO stats_models (model, total, ok, errors, input_tokens, output_tokens) VALUES (?, ?, ?, ?, ?, ?)`
          )
          for (const [k, b] of Object.entries(raw.models ?? {})) model.run(k, ...total(b))
          const account = db.prepare(
            `INSERT OR REPLACE INTO stats_accounts (account_id, total, ok, errors, input_tokens, output_tokens) VALUES (?, ?, ?, ?, ?, ?)`
          )
          for (const [k, b] of Object.entries(raw.accounts ?? {})) account.run(k, ...total(b))
          const key = db.prepare(
            `INSERT OR REPLACE INTO stats_keys (key_id, total, ok, errors, input_tokens, output_tokens) VALUES (?, ?, ?, ?, ?, ?)`
          )
          for (const [k, b] of Object.entries(raw.keys ?? {})) key.run(k, ...total(b))
          const day_key = db.prepare(
            `INSERT OR REPLACE INTO stats_day_keys (day, key_id, count) VALUES (?, ?, ?)`
          )
          for (const [d, map] of Object.entries(raw.day_keys ?? {})) {
            for (const [k, n] of Object.entries(map ?? {})) day_key.run(d, k, Number(n) || 0)
          }
        })
        done.push("stats")
      }
    }
  }

  if (count(db, "request_logs") === 0) {
    const dir = join(config.log_dir, "requests")
    if (existsSync(dir)) {
      const files = readdirSync(dir).filter((n) => n.endsWith(".jsonl")).sort()
      if (files.length) {
        const insert = db.prepare(
          `INSERT INTO request_logs (ts, key_id, key_name, account_id, account_name, model, requested_model, status, ok, input_tokens, output_tokens, duration_ms, error, payload_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        let imported = 0
        tx(db, () => {
          for (const name of files) {
            let text = ""
            try {
              text = readFileSync(join(dir, name), "utf8")
            } catch {
              continue
            }
            for (const line of text.split("\n")) {
              if (!line.trim()) continue
              let entry
              try {
                entry = JSON.parse(line)
              } catch {
                continue
              }
              insert.run(
                Number(entry.ts) || 0,
                String(entry.key_id ?? ""),
                String(entry.key_name ?? ""),
                String(entry.account_id ?? ""),
                String(entry.account_name ?? ""),
                String(entry.model ?? ""),
                String(entry.requested_model ?? ""),
                Number(entry.status) || 0,
                entry.ok ? 1 : 0,
                Number(entry.input_tokens) || 0,
                Number(entry.output_tokens) || 0,
                Number(entry.duration_ms) || 0,
                String(entry.error ?? ""),
                JSON.stringify(entry)
              )
              imported += 1
            }
          }
        })
        done.push(`logs ${imported}`)
      }
    }
  }

  return done
}