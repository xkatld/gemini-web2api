import { randomBytes } from "node:crypto"
import type { Database } from "bun:sqlite"
import type { ApiKey } from "./types.ts"

const UPSERT_SQL = `INSERT OR REPLACE INTO keys (id, name, key, enabled, created_at, last_used_at, rpm, daily_limit, concurrency, models_json, requests, errors)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`

function new_secret(): string {
  return "sk-gemini-" + randomBytes(24).toString("hex")
}

function new_id(): string {
  return "k" + randomBytes(4).toString("hex")
}

function row_to_key(row: any): ApiKey {
  return {
    id: row.id,
    name: row.name,
    key: row.key,
    enabled: !!row.enabled,
    created_at: row.created_at,
    last_used_at: row.last_used_at,
    rpm: row.rpm,
    daily_limit: row.daily_limit,
    concurrency: row.concurrency,
    models: JSON.parse(row.models_json || "[]"),
    requests: row.requests,
    errors: row.errors,
  }
}

export class Keys {
  db: Database
  upsert_stmt: ReturnType<Database["prepare"]>
  delete_stmt: ReturnType<Database["prepare"]>
  keys: ApiKey[]

  constructor(db: Database) {
    this.db = db
    this.upsert_stmt = db.prepare(UPSERT_SQL)
    this.delete_stmt = db.prepare("DELETE FROM keys WHERE id = ?")
    this.keys = (db.prepare("SELECT * FROM keys ORDER BY created_at ASC").all() as any[]).map(row_to_key)
  }

  flush() {}

  schedule_flush() {}

  flush_now() {}

  save(record: ApiKey) {
    this.upsert_stmt.run(
      record.id,
      record.name ?? "",
      record.key,
      record.enabled ? 1 : 0,
      Number(record.created_at) || 0,
      Number(record.last_used_at) || 0,
      Number(record.rpm) || 0,
      Number(record.daily_limit) || 0,
      Number(record.concurrency) || 0,
      JSON.stringify(Array.isArray(record.models) ? record.models : []),
      Number(record.requests) || 0,
      Number(record.errors) || 0
    )
  }

  list(): ApiKey[] {
    return this.keys
  }

  get(id: string): ApiKey | null {
    return this.keys.find((k) => k.id === id) ?? null
  }

  find(secret: string | undefined): ApiKey | null {
    if (!secret) return null
    const found = this.keys.find((k) => k.key === secret)
    if (!found || !found.enabled) return null
    return found
  }

  create(input: { name?: unknown; rpm?: unknown; daily_limit?: unknown; concurrency?: unknown; models?: unknown }): ApiKey {
    const { name, rpm, daily_limit, concurrency, models } = input
    const now = Date.now()
    const record: ApiKey = {
      id: new_id(),
      name: String(name ?? "").trim() || "default",
      key: new_secret(),
      enabled: true,
      created_at: now,
      last_used_at: 0,
      rpm: Math.max(0, Number(rpm) || 0),
      daily_limit: Math.max(0, Number(daily_limit) || 0),
      concurrency: Math.max(0, Number(concurrency) || 0),
      models: Array.isArray(models) ? models.map(String).filter(Boolean) : [],
      requests: 0,
      errors: 0,
    }
    this.keys.push(record)
    this.save(record)
    return record
  }

  patch(id: string, fields: any): ApiKey | null {
    const record = this.get(id)
    if (!record) return null
    if (typeof fields.name === "string" && fields.name.trim()) record.name = fields.name.trim()
    if (typeof fields.enabled === "boolean") record.enabled = fields.enabled
    if (fields.rpm !== undefined) record.rpm = Math.max(0, Number(fields.rpm) || 0)
    if (fields.daily_limit !== undefined) record.daily_limit = Math.max(0, Number(fields.daily_limit) || 0)
    if (fields.concurrency !== undefined) record.concurrency = Math.max(0, Number(fields.concurrency) || 0)
    if (Array.isArray(fields.models)) record.models = fields.models.map(String).filter(Boolean)
    this.save(record)
    return record
  }

  rotate(id: string): ApiKey | null {
    const record = this.get(id)
    if (!record) return null
    record.key = new_secret()
    this.save(record)
    return record
  }

  remove(id: string): boolean {
    const idx = this.keys.findIndex((k) => k.id === id)
    if (idx < 0) return false
    this.keys.splice(idx, 1)
    this.delete_stmt.run(id)
    return true
  }

  touch(id: string, { ok, ts = Date.now() }: { ok: boolean; ts?: number }): ApiKey | null {
    const record = this.get(id)
    if (!record) return null
    record.requests = (record.requests ?? 0) + 1
    if (!ok) record.errors = (record.errors ?? 0) + 1
    record.last_used_at = ts
    this.save(record)
    return record
  }
}