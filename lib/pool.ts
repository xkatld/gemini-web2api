import { createHash } from "node:crypto"
import type { Account, Config } from "./types.ts"
import type { Store } from "./store.ts"

export function account_full(account: Account | null): boolean {
  const usage = account?.usage
  if (!usage || !Array.isArray(usage.windows)) return false
  return usage.windows.some((w) => !w.aside && typeof w.used === "number" && w.used >= 100)
}

export function account_usable(account: Account | null, now = Date.now()): boolean {
  if (!account || !account.enabled) return false
  if (account.state === "expired") return false
  if (account.cooldown_until && account.cooldown_until > now) return false
  return true
}

export function candidates(
  store: Store,
  now = Date.now(),
  affinity = "",
  options: { model?: string; inflight_of?: (id: string) => number } = {}
): Account[] {
  const inflight_of = options.inflight_of ?? (() => 0)
  const is_guest = (a: Account) => a.auth?.access === "anonymous"
  const list = store
    .list()
    .filter((a) => account_usable(a, now))
    .filter((a) => !(options.model && options.model !== "gemini-auto" && is_guest(a)))
    .sort((a, b) => {
      const fa = account_full(a) ? 1 : 0
      const fb = account_full(b) ? 1 : 0
      if (fa !== fb) return fa - fb
      const ia = inflight_of(a.id), ib = inflight_of(b.id)
      if (ia !== ib) return ia - ib
      const la = a.stats?.last_used ?? 0
      const lb = b.stats?.last_used ?? 0
      if (la !== lb) return la - lb
      return (a.stats?.requests ?? 0) - (b.stats?.requests ?? 0)
    })
  if (!affinity || list.length < 2) return list
  const fa0 = account_full(list[0]) ? 1 : 0, ia0 = inflight_of(list[0].id)
  const tied = list.filter((a) => (account_full(a) ? 1 : 0) === fa0 && inflight_of(a.id) === ia0)
  if (tied.length < 2) return list
  const sorted = [...tied].sort((a, b) => String(a.id).localeCompare(String(b.id)))
  const digest = createHash("sha1").update(String(affinity)).digest()
  const picked = sorted[digest.readUInt32BE(0) % sorted.length]
  return [picked, ...list.filter((a) => a.id !== picked.id)]
}

export function cooldown_until(config: Config, wait_ms: number): number {
  const ms = wait_ms && wait_ms > 0 ? Math.min(wait_ms, 3600_000) : config.cooldown_seconds * 1000
  return Date.now() + ms
}

export function is_expired_message(message: unknown): boolean {
  const text = String(message ?? "")
  return text.includes("登录已失效") || text.includes("请重新登录") || text.includes("gemini_signed_out")
}