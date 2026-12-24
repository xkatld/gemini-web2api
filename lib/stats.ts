import type { Database } from "bun:sqlite"

export type Bucket = {
  total: number
  ok: number
  errors: number
  input_tokens: number
  output_tokens: number
}

export type StatsData = Bucket & {
  started_at: number
  days: Record<string, Bucket>
  models: Record<string, Bucket>
  accounts: Record<string, Bucket>
  keys: Record<string, Bucket>
  day_keys: Record<string, Record<string, number>>
}

function empty_bucket(): Bucket {
  return { total: 0, ok: 0, errors: 0, input_tokens: 0, output_tokens: 0 }
}

function row_bucket(row: any): Bucket {
  return {
    total: row.total,
    ok: row.ok,
    errors: row.errors,
    input_tokens: row.input_tokens,
    output_tokens: row.output_tokens,
  }
}

const UPSERT_TAIL = `ON CONFLICT(%KEY%) DO UPDATE SET total = total + 1, ok = ok + excluded.ok, errors = errors + excluded.errors, input_tokens = input_tokens + excluded.input_tokens, output_tokens = output_tokens + excluded.output_tokens`

export class Stats {
  db: Database
  totals_stmt: ReturnType<Database["prepare"]>
  day_stmt: ReturnType<Database["prepare"]>
  model_stmt: ReturnType<Database["prepare"]>
  account_stmt: ReturnType<Database["prepare"]>
  key_stmt: ReturnType<Database["prepare"]>
  day_key_stmt: ReturnType<Database["prepare"]>
  data: StatsData

  constructor(db: Database) {
    this.db = db
    this.totals_stmt = db.prepare(
      `INSERT INTO stats_totals (id, started_at, total, ok, errors, input_tokens, output_tokens) VALUES (1, ?, 1, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET total = total + 1, ok = ok + excluded.ok, errors = errors + excluded.errors, input_tokens = input_tokens + excluded.input_tokens, output_tokens = output_tokens + excluded.output_tokens`
    )
    this.day_stmt = db.prepare(
      `INSERT INTO stats_days (day, total, ok, errors, input_tokens, output_tokens) VALUES (?, 1, ?, ?, ?, ?)
       ${UPSERT_TAIL.replace("%KEY%", "day")}`
    )
    this.model_stmt = db.prepare(
      `INSERT INTO stats_models (model, total, ok, errors, input_tokens, output_tokens) VALUES (?, 1, ?, ?, ?, ?)
       ${UPSERT_TAIL.replace("%KEY%", "model")}`
    )
    this.account_stmt = db.prepare(
      `INSERT INTO stats_accounts (account_id, total, ok, errors, input_tokens, output_tokens) VALUES (?, 1, ?, ?, ?, ?)
       ${UPSERT_TAIL.replace("%KEY%", "account_id")}`
    )
    this.key_stmt = db.prepare(
      `INSERT INTO stats_keys (key_id, total, ok, errors, input_tokens, output_tokens) VALUES (?, 1, ?, ?, ?, ?)
       ${UPSERT_TAIL.replace("%KEY%", "key_id")}`
    )
    this.day_key_stmt = db.prepare(
      `INSERT INTO stats_day_keys (day, key_id, count) VALUES (?, ?, 1)
       ON CONFLICT(day, key_id) DO UPDATE SET count = count + 1`
    )
    this.data = this.empty_data(0)
    this.load()
  }

  empty_data(started_at: number): StatsData {
    return { started_at, ...empty_bucket(), days: {}, models: {}, accounts: {}, keys: {}, day_keys: {} }
  }

  load() {
    const totals = this.db.prepare("SELECT * FROM stats_totals WHERE id = 1").get() as any
    if (!totals) {
      const started_at = Date.now()
      this.db.prepare("INSERT INTO stats_totals (id, started_at) VALUES (1, ?)").run(started_at)
      this.data = this.empty_data(started_at)
      return
    }
    const data: StatsData = { started_at: totals.started_at, ...row_bucket(totals), days: {}, models: {}, accounts: {}, keys: {}, day_keys: {} }
    for (const row of this.db.prepare("SELECT * FROM stats_days").all() as any[]) data.days[row.day] = row_bucket(row)
    for (const row of this.db.prepare("SELECT * FROM stats_models").all() as any[]) data.models[row.model] = row_bucket(row)
    for (const row of this.db.prepare("SELECT * FROM stats_accounts").all() as any[]) data.accounts[row.account_id] = row_bucket(row)
    for (const row of this.db.prepare("SELECT * FROM stats_keys").all() as any[]) data.keys[row.key_id] = row_bucket(row)
    for (const row of this.db.prepare("SELECT * FROM stats_day_keys").all() as any[]) {
      const map = (data.day_keys[row.day] ??= {})
      map[row.key_id] = row.count
    }
    this.data = data
  }

  flush() {}

  schedule_flush() {}

  flush_now() {}

  day_key(ts = Date.now()): string {
    return new Date(ts).toISOString().slice(0, 10)
  }

  bump(bucket: Bucket, ok: boolean, input_tokens: number, output_tokens: number) {
    bucket.total += 1
    if (ok) bucket.ok += 1
    else bucket.errors += 1
    bucket.input_tokens += input_tokens
    bucket.output_tokens += output_tokens
  }

  record({
    ok,
    model,
    account_id,
    key_id,
    input_tokens = 0,
    output_tokens = 0,
    charge = true,
  }: {
    ok: boolean
    model?: string
    account_id?: string
    key_id?: string
    input_tokens?: number
    output_tokens?: number
    charge?: boolean
  }) {
    const day = this.day_key()
    const ok_n = ok ? 1 : 0
    const err_n = ok ? 0 : 1
    this.bump(this.data, ok, input_tokens, output_tokens)
    this.totals_stmt.run(this.data.started_at, ok_n, err_n, input_tokens, output_tokens)
    const daily = (this.data.days[day] ??= empty_bucket())
    this.bump(daily, ok, input_tokens, output_tokens)
    this.day_stmt.run(day, ok_n, err_n, input_tokens, output_tokens)
    if (model) {
      const mb = (this.data.models[model] ??= empty_bucket())
      this.bump(mb, ok, input_tokens, output_tokens)
      this.model_stmt.run(model, ok_n, err_n, input_tokens, output_tokens)
    }
    if (account_id) {
      const ab = (this.data.accounts[account_id] ??= empty_bucket())
      this.bump(ab, ok, input_tokens, output_tokens)
      this.account_stmt.run(account_id, ok_n, err_n, input_tokens, output_tokens)
    }
    if (key_id) {
      const kb = (this.data.keys[key_id] ??= empty_bucket())
      this.bump(kb, ok, input_tokens, output_tokens)
      this.key_stmt.run(key_id, ok_n, err_n, input_tokens, output_tokens)
      if (charge) {
        const day_map = (this.data.day_keys[day] ??= {})
        day_map[key_id] = (day_map[key_id] ?? 0) + 1
        this.day_key_stmt.run(day, key_id)
      }
    }
  }

  key_day_count(key_id: string, ts = Date.now()): number {
    const day_map = this.data.day_keys[this.day_key(ts)] ?? {}
    return day_map[key_id] ?? 0
  }

  overview(days = 14) {
    const list = []
    const now = new Date()
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400_000)
      const key = this.day_key(d.getTime())
      list.push({ date: key, ...(this.data.days[key] ?? empty_bucket()) })
    }
    return {
      started_at: this.data.started_at,
      total: this.data.total,
      ok: this.data.ok,
      errors: this.data.errors,
      input_tokens: this.data.input_tokens,
      output_tokens: this.data.output_tokens,
      days: list,
      models: Object.entries(this.data.models)
        .map(([id, b]) => ({ id, ...b }))
        .sort((a, b) => b.total - a.total),
      accounts: this.data.accounts,
      keys: this.data.keys,
    }
  }
}