import { createServer, type Server } from "node:http"
import type { Socket } from "node:net"
import { open_db } from "../lib/db.ts"
import { Store } from "../lib/store.ts"
import { Keys } from "../lib/keys.ts"
import { Stats } from "../lib/stats.ts"
import { RequestLogs } from "../lib/logs.ts"
import { RateLimiter } from "../lib/ratelimit.ts"
import { Proxies } from "../lib/proxies.ts"
import { AccountGate } from "../lib/account_gate.ts"
import { load_config } from "../lib/config.ts"
import { handle_chat } from "../lib/proxy.ts"
import type { Ctx } from "../lib/types.ts"

export type UpstreamFn = (auth: any, url: string, init: any) => Promise<Response>

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

export function make_ctx(options: { account_concurrency?: number; request_timeout_seconds?: number; max_retries?: number; upstream?: UpstreamFn } = {}) {
  const base = load_config()
  const config = {
    ...base,
    api_keys: ["test-key"],
    account_concurrency: options.account_concurrency ?? 2,
    request_timeout_seconds: options.request_timeout_seconds ?? 10,
    max_retries: options.max_retries ?? 3,
    cooldown_seconds: 5,
    key_default_rpm: 0,
    key_default_daily: 0,
    key_default_concurrency: 0,
  }
  const db = open_db(":memory:")
  const store = new Store(db)
  const stats = new Stats(db)
  const keys = new Keys(db)
  const logs = new RequestLogs(db, 14)
  const limiter = new RateLimiter(config, stats)
  const proxies = new Proxies(db)
  const account_gate = new AccountGate(config.account_concurrency)
  const upstream: UpstreamFn = options.upstream ?? (async () => Response.json({ ok: true }))
  const plugin = {
    config: async (cfg: any) => {
      cfg.provider = { "gemini-web": { models: {} } }
    },
    provider: {
      models: async () => ({ "gemini-auto": { name: "Auto", limit: { context: 128000, output: 32768 } } }),
    },
    auth: {
      loader: async (getAuth: any) => {
        const auth = await getAuth()
        return { fetch: (url: string, init: any) => upstream(auth, url, init) }
      },
    },
  }
  const ctx: Ctx = {
    config, store, stats, keys, logs, limiter, account_gate, proxies, plugin,
    log: { info() {}, warn() {}, error() {} },
  } as unknown as Ctx
  for (const email of ["a1@example.com", "a2@example.com", "a3@example.com"]) {
    store.upsert({
      type: "oauth",
      accountId: email,
      name: email,
      access: JSON.stringify({ cookies: { "__Secure-1PSID": "shared-psid", "OSID": email } }),
      refresh: "",
      metadata: {},
    })
  }
  return { ctx, db }
}

export async function start_chat_server(ctx: Ctx) {
  const sockets = new Set<Socket>()
  const server: Server = createServer((req, res) => {
    handle_chat(ctx, req, res).catch(() => {
      try {
        if (!res.writableEnded) res.end()
      } catch {}
    })
  })
  server.on("connection", (socket) => {
    sockets.add(socket)
    socket.on("close", () => sockets.delete(socket))
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()))
  const address = server.address() as { port: number }
  return {
    url: `http://127.0.0.1:${address.port}`,
    async close() {
      for (const s of sockets) s.destroy()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    },
  }
}

export function limiter_active_size(limiter: any): number {
  return limiter.active.size
}
