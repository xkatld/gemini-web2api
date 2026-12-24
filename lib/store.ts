import { createHash } from "node:crypto"
import type { Database } from "bun:sqlite"
import type { Account, AccountStats } from "./types.ts"
import { SYNC_COOKIE_NAMES } from "./cookie_sync.ts"

const AUTH_KEYS = ["access", "refresh", "expires", "uid", "accountId", "metadata", "name"]

const UPSERT_SQL = `INSERT OR REPLACE INTO accounts (id, account_id, uid, enabled, state, cooldown_until, error, usage_json, usage_at, created_at, updated_at, auth_json, stats_requests, stats_errors, stats_last_used, stats_last_error)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`

function row_to_account(row: any): Account {
  return {
    id: row.id,
    account_id: row.account_id,
    uid: row.uid,
    enabled: !!row.enabled,
    auth: JSON.parse(row.auth_json || "{}"),
    state: row.state,
    cooldown_until: row.cooldown_until,
    error: row.error,
    usage: row.usage_json ? JSON.parse(row.usage_json) : null,
    usage_at: row.usage_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
    stats: {
      requests: row.stats_requests,
      errors: row.stats_errors,
      last_used: row.stats_last_used,
      last_error: row.stats_last_error,
    },
  }
}

function account_cookies(account: Account): Record<string, string> {
  try { return JSON.parse(String(account.auth?.access ?? ""))?.cookies ?? {} } catch { return {} }
}

export class Store {
  db: Database
  upsert_stmt: ReturnType<Database["prepare"]>
  delete_stmt: ReturnType<Database["prepare"]>
  accounts: Account[]

  constructor(db: Database) {
    this.db = db
    this.upsert_stmt = db.prepare(UPSERT_SQL)
    this.delete_stmt = db.prepare("DELETE FROM accounts WHERE id = ?")
    this.accounts = (db.prepare("SELECT * FROM accounts ORDER BY created_at ASC").all() as any[]).map(row_to_account)
  }

  flush() {}

  schedule_flush() {}

  flush_now() {}

  save(account: Account) {
    const stats = account.stats ?? { requests: 0, errors: 0, last_used: 0, last_error: "" }
    this.upsert_stmt.run(
      account.id,
      account.account_id ?? "",
      account.uid ?? "",
      account.enabled ? 1 : 0,
      account.state ?? "ok",
      Number(account.cooldown_until) || 0,
      account.error ?? "",
      account.usage == null ? null : JSON.stringify(account.usage),
      Number(account.usage_at) || 0,
      Number(account.created_at) || 0,
      Number(account.updated_at) || 0,
      JSON.stringify(account.auth ?? {}),
      Number(stats.requests) || 0,
      Number(stats.errors) || 0,
      Number(stats.last_used) || 0,
      String(stats.last_error ?? "")
    )
  }

  list(): Account[] {
    return this.accounts
  }

  get(id: string): Account | null {
    return this.accounts.find((a) => a.id === id) ?? null
  }

  auth_of(id: string): Record<string, any> | null {
    const account = this.get(id)
    return account ? { ...account.auth } : null
  }

  upsert(result: any): Account {
    const auth: Record<string, any> = { ...result }
    delete auth.provider
    auth.type = auth.key ? "api" : "oauth"
    const account_id = auth.accountId || auth.name || "Gemini 账号"
    const id = createHash("sha256").update(`${account_id}|${auth.uid ?? ""}|${auth.key ?? ""}`).digest("hex").slice(0, 12)
    const now = Date.now()
    const existing = this.accounts.find((a) => a.id === id)
    if (existing) {
      existing.auth = { ...existing.auth, ...auth }
      existing.account_id = account_id
      existing.uid = auth.uid ?? ""
      existing.state = "ok"
      existing.error = ""
      existing.cooldown_until = 0
      existing.updated_at = now
      this.save(existing)
      return existing
    }
    const account: Account = {
      id,
      account_id,
      uid: auth.uid ?? "",
      enabled: true,
      auth,
      state: "ok",
      cooldown_until: 0,
      error: "",
      usage: null,
      usage_at: 0,
      created_at: now,
      updated_at: now,
      stats: { requests: 0, errors: 0, last_used: 0, last_error: "" },
    }
    this.accounts.push(account)
    this.save(account)
    return account
  }

  save_auth(body: any): Account | null {
    if (!body || typeof body !== "object") return null
    const account =
      this.accounts.find((a) => a.auth.accountId && a.auth.accountId === body.accountId) ??
      this.accounts.find((a) => a.account_id === body.accountId) ??
      this.accounts.find((a) => a.auth.refresh && a.auth.refresh === body.refresh)
    if (!account) return null
    const next = { ...account.auth }
    for (const key of AUTH_KEYS) if (body[key] !== undefined) next[key] = body[key]
    next.type = body.key ? "api" : "oauth"
    account.auth = next
    account.updated_at = Date.now()
    this.save(account)
    this.sync_group_cookies(account, body.access)
    return account
  }

  sync_group_cookies(source: Account, raw_access: unknown) {
    if (typeof raw_access !== "string") return
    let incoming: Record<string, string> = {}
    try { incoming = JSON.parse(raw_access)?.cookies ?? {} } catch { return }
    const source_cookies = account_cookies(source)
    const group_psid = source_cookies["__Secure-1PSID"] ?? ""
    if (!group_psid) return
    const patch: Record<string, string> = {}
    for (const name of SYNC_COOKIE_NAMES) {
      if (typeof incoming[name] === "string" && incoming[name]) patch[name] = incoming[name]
    }
    if (!Object.keys(patch).length) return
    for (const other of this.accounts) {
      if (other.id === source.id || other.auth?.access === "anonymous") continue
      const other_cookies = account_cookies(other)
      if (other_cookies["__Secure-1PSID"] !== group_psid) continue
      const merged = { ...other_cookies, ...patch }
      other.auth = { ...other.auth, access: JSON.stringify({ cookies: merged }) }
      this.save(other)
    }
  }

  patch(id: string, fields: Partial<Account>): Account | null {
    const account = this.get(id)
    if (!account) return null
    Object.assign(account, fields)
    account.updated_at = Date.now()
    this.save(account)
    return account
  }

  remove(id: string): boolean {
    const idx = this.accounts.findIndex((a) => a.id === id)
    if (idx < 0) return false
    this.accounts.splice(idx, 1)
    this.delete_stmt.run(id)
    return true
  }

  touch(id: string, patch: Partial<AccountStats>): Account | null {
    const account = this.get(id)
    if (!account) return null
    account.stats = { ...account.stats, ...patch }
    account.updated_at = Date.now()
    this.save(account)
    return account
  }

  apply(id: string, fields: Partial<Account> | null, stats?: Partial<AccountStats>): Account | null {
    const account = this.get(id)
    if (!account) return null
    if (fields) Object.assign(account, fields)
    if (stats) account.stats = { ...account.stats, ...stats }
    account.updated_at = Date.now()
    this.save(account)
    return account
  }
}