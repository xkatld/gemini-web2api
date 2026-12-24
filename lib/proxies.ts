import { randomBytes } from "node:crypto"
import { AsyncLocalStorage } from "node:async_hooks"
import type { Database } from "bun:sqlite"
import type { ProxyRecord } from "./types.ts"
import type { Store } from "./store.ts"
import { account_usable } from "./pool.ts"

const TEST_URL = "https://gemini.google.com/"
const TEST_TIMEOUT_MS = 10_000

export const proxy_context = new AsyncLocalStorage<string>()

let installed = false

export function install_proxy_fetch() {
  if (installed) return
  installed = true
  const original = globalThis.fetch
  globalThis.fetch = ((input: any, init: any = {}) => {
    const proxy = proxy_context.getStore()
    if (!proxy || init.proxy) return original(input, init)
    return original(input, { ...init, proxy })
  }) as typeof fetch
}

export function normalize_proxy_url(raw: unknown): string | null {
  const text = String(raw ?? "").trim()
  if (!text) return null
  const with_scheme = /^[a-z]+:\/\//i.test(text) ? text : `http://${text}`
  let url: URL
  try {
    url = new URL(with_scheme)
  } catch {
    return null
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null
  if (!url.hostname) return null
  url.pathname = ""
  url.search = ""
  url.hash = ""
  return url.href.replace(/\/$/, "")
}

export function mask_proxy_url(raw: string): string {
  try {
    const url = new URL(raw)
    const auth = url.username ? "****@" : ""
    return `${url.protocol}//${auth}${url.host}`
  } catch {
    return raw
  }
}

const UPSERT_SQL = `INSERT OR REPLACE INTO proxies (id, url, ok, latency_ms, error, tested_at, created_at)
VALUES (?, ?, ?, ?, ?, ?, ?)`

function row_to_proxy(row: any): ProxyRecord {
  return {
    id: row.id,
    url: row.url,
    ok: !!row.ok,
    latency_ms: row.latency_ms,
    error: row.error,
    tested_at: row.tested_at,
    created_at: row.created_at,
  }
}

export class Proxies {
  db: Database
  upsert_stmt: ReturnType<Database["prepare"]>
  delete_stmt: ReturnType<Database["prepare"]>
  bindings: Map<string, string>
  cursor: number
  proxies: ProxyRecord[]

  constructor(db: Database) {
    this.db = db
    this.upsert_stmt = db.prepare(UPSERT_SQL)
    this.delete_stmt = db.prepare("DELETE FROM proxies WHERE id = ?")
    this.bindings = new Map()
    this.cursor = 0
    this.proxies = (db.prepare("SELECT * FROM proxies ORDER BY created_at ASC").all() as any[]).map(row_to_proxy)
  }

  flush() {}

  schedule_flush() {}

  flush_now() {}

  save(record: ProxyRecord) {
    this.upsert_stmt.run(
      record.id,
      record.url,
      record.ok ? 1 : 0,
      Number(record.latency_ms) || 0,
      record.error ?? "",
      Number(record.tested_at) || 0,
      Number(record.created_at) || 0
    )
  }

  list(): ProxyRecord[] {
    return this.proxies
  }

  get(id: string): ProxyRecord | null {
    return this.proxies.find((p) => p.id === id) ?? null
  }

  add(text: string): { added: ProxyRecord[]; invalid: string[] } {
    const lines = String(text ?? "").split(/\r?\n/)
    const seen = new Set(this.proxies.map((p) => p.url))
    const added: ProxyRecord[] = []
    const invalid: string[] = []
    for (const line of lines) {
      if (!line.trim()) continue
      const url = normalize_proxy_url(line)
      if (!url) {
        invalid.push(line.trim())
        continue
      }
      if (seen.has(url)) continue
      seen.add(url)
      const record: ProxyRecord = {
        id: "p" + randomBytes(4).toString("hex"),
        url,
        ok: false,
        latency_ms: 0,
        error: "",
        tested_at: 0,
        created_at: Date.now(),
      }
      this.proxies.push(record)
      this.save(record)
      added.push(record)
    }
    return { added, invalid }
  }

  remove(id: string): boolean {
    const idx = this.proxies.findIndex((p) => p.id === id)
    if (idx < 0) return false
    this.proxies.splice(idx, 1)
    this.delete_stmt.run(id)
    return true
  }

  async test_one(record: ProxyRecord): Promise<ProxyRecord> {
    const started = Date.now()
    try {
      const res = await fetch(TEST_URL, {
        method: "HEAD",
        proxy: record.url,
        signal: AbortSignal.timeout(TEST_TIMEOUT_MS),
      } as any)
      await res.body?.cancel().catch(() => {})
      record.ok = true
      record.latency_ms = Date.now() - started
      record.error = ""
    } catch (e: any) {
      record.ok = false
      record.latency_ms = 0
      record.error = e?.cause?.message ?? e?.message ?? String(e)
    }
    record.tested_at = Date.now()
    this.save(record)
    return record
  }

  async test_all(): Promise<ProxyRecord[]> {
    await Promise.all(this.proxies.map((p) => this.test_one(p)))
    return this.proxies
  }

  usable(): ProxyRecord[] {
    return this.proxies.filter((p) => p.ok)
  }

  rebind(store: Store): Map<string, string> {
    this.bindings.clear()
    const usable = this.usable()
    if (!usable.length) return this.bindings
    const accounts = store.list().filter((a) => account_usable(a))
    for (const account of accounts) {
      const proxy = usable[this.cursor % usable.length]
      this.cursor++
      this.bindings.set(account.id, proxy.id)
    }
    return this.bindings
  }

  binding_of(account_id: string): ProxyRecord | null {
    const proxy_id = this.bindings.get(account_id)
    if (!proxy_id) return null
    const record = this.get(proxy_id)
    return record?.ok ? record : null
  }

  proxy_url_for(account_id: string): string | null {
    const record = this.binding_of(account_id)
    return record ? record.url : null
  }

  run_with<T>(account_id: string, fn: () => T): T {
    const url = this.proxy_url_for(account_id)
    if (!url) return fn()
    return proxy_context.run(url, fn)
  }

  binding_view(): Record<string, { proxy_id: string; url: string }> {
    const out: Record<string, { proxy_id: string; url: string }> = {}
    for (const [account_id, proxy_id] of this.bindings) {
      const record = this.get(proxy_id)
      if (record?.ok) out[account_id] = { proxy_id, url: mask_proxy_url(record.url) }
    }
    return out
  }
}

export function public_proxy(record: ProxyRecord, binding_count = 0) {
  return {
    id: record.id,
    url: mask_proxy_url(record.url),
    ok: record.ok,
    latency_ms: record.latency_ms,
    error: record.error,
    tested_at: record.tested_at,
    created_at: record.created_at,
    bindings: binding_count,
  }
}