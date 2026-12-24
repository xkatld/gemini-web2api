import { createServer } from "node:http"
import { createReadStream, existsSync, statSync } from "node:fs"
import { resolve, extname, sep } from "node:path"
import { load_config } from "./lib/config.ts"
import { create_logger } from "./lib/log.ts"
import { Store } from "./lib/store.ts"
import { Stats } from "./lib/stats.ts"
import { Keys } from "./lib/keys.ts"
import { RequestLogs } from "./lib/logs.ts"
import { RateLimiter } from "./lib/ratelimit.ts"
import { Proxies, install_proxy_fetch } from "./lib/proxies.ts"
import { AccountGate } from "./lib/account_gate.ts"
import { create_plugin } from "./lib/plugin.ts"
import { open_db, migrate_from_files } from "./lib/db.ts"
import { Settings } from "./lib/settings.ts"
import { session_of } from "./lib/auth.ts"
import * as api from "./lib/api.ts"
import { error_body, handle_chat, handle_models, read_body, send_json } from "./lib/proxy.ts"
import type { Ctx, Req, Res } from "./lib/types.ts"

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
}

async function json_body(req: Req): Promise<any> {
  const raw = await read_body(req, 4 * 1024 * 1024)
  if (!raw.length) return {}
  try {
    return JSON.parse(raw.toString("utf8"))
  } catch {
    return {}
  }
}

function serve_static(ctx: Ctx, req: Req, res: Res, pathname: string) {
  const root = ctx.config.web_dir
  const rel = pathname === "/" ? "/index.html" : pathname
  const target = resolve(root, "." + rel)
  if (!target.startsWith(root + sep) && target !== root) {
    res.writeHead(403)
    return res.end()
  }
  let file = target
  if (!existsSync(file) || statSync(file).isDirectory()) file = resolve(root, "index.html")
  if (!existsSync(file)) {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" })
    return res.end("web ui is not built")
  }
  const stat = statSync(file)
  res.writeHead(200, {
    "content-type": MIME[extname(file).toLowerCase()] ?? "application/octet-stream",
    "content-length": stat.size,
    "cache-control": file.includes(`${sep}assets${sep}`) ? "public, max-age=31536000, immutable" : "no-cache",
  })
  createReadStream(file).pipe(res)
}

async function handle_api(ctx: Ctx, req: Req, res: Res, url: URL) {
  const path = url.pathname
  const method = req.method
  if (path === "/api/login" && method === "POST") {
    const body = await json_body(req)
    return api.api_login(ctx, req, body, res)
  }
  if (path === "/api/logout" && method === "POST") return api.api_logout(ctx, req, res)
  const session = session_of(ctx.config, req)
  if (!session) return send_json(res, 401, { error: "unauthorized" })
  req.session = session
  if (path === "/api/me" && method === "GET") return api.api_me(ctx, req, res)
  if (path === "/api/config" && method === "GET") return api.api_config_view(ctx, res)
  if (path === "/api/overview" && method === "GET") return api.api_overview(ctx, res)
  if (path === "/api/accounts" && method === "GET") return api.api_accounts(ctx, url.searchParams, res)
  if (path === "/api/accounts/signin/start" && method === "POST") {
    const body = await json_body(req)
    return api.api_signin_start(ctx, body, res)
  }
  if (path === "/api/accounts/signin/status" && method === "GET") return api.api_signin_status(ctx, req, res)
  if (path === "/api/accounts/signin/cancel" && method === "POST") return api.api_signin_cancel(ctx, req, res)
  if (path === "/api/accounts/guest" && method === "POST") return api.api_guest(ctx, res)
  if (path === "/api/accounts/import-cookie" && method === "POST") {
    const body = await json_body(req)
    return api.api_account_cookie_import(ctx, body, res)
  }
  if (path === "/api/accounts/usage" && method === "POST") return api.api_accounts_usage(ctx, res)
  const account_usage = /^\/api\/accounts\/([^/]+)\/usage$/.exec(path)
  if (account_usage && method === "POST") return api.api_account_usage(ctx, decodeURIComponent(account_usage[1]), res)
  if (path === "/api/models" && method === "GET") return api.api_models(ctx, res, url.searchParams.get("refresh") === "1")
  if (path === "/api/stats" && method === "GET") return api.api_stats(ctx, url.searchParams, res)
  if (path === "/api/keys" && method === "GET") return api.api_keys(ctx, url.searchParams, res)
  if (path === "/api/keys" && method === "POST") {
    const body = await json_body(req)
    return api.api_key_create(ctx, body, res)
  }
  if (path === "/api/logs" && method === "GET") return api.api_logs(ctx, url.searchParams, res)
  if (path === "/api/logs" && method === "DELETE") return api.api_logs_clear(ctx, res)
  if (path === "/api/admin" && method === "GET") return api.api_admin_view(ctx, res)
  if (path === "/api/admin" && method === "PUT") {
    const body = await json_body(req)
    return api.api_admin_update(ctx, body, res)
  }
  if (path === "/api/proxies" && method === "GET") return api.api_proxies(ctx, res)
  if (path === "/api/proxies" && method === "POST") {
    const body = await json_body(req)
    return api.api_proxies_add(ctx, body, res)
  }
  if (path === "/api/proxies/test" && method === "POST") return api.api_proxies_test(ctx, res)
  const proxy = /^\/api\/proxies\/([^/]+)(\/test)?$/.exec(path)
  if (proxy) {
    const id = decodeURIComponent(proxy[1])
    if (proxy[2] && method === "POST") return api.api_proxy_test(ctx, id, res)
    if (method === "DELETE") return api.api_proxy_delete(ctx, id, res)
  }
  const account = /^\/api\/accounts\/([^/]+)$/.exec(path)
  if (account) {
    const id = decodeURIComponent(account[1])
    if (method === "PATCH") {
      const body = await json_body(req)
      return api.api_account_patch(ctx, id, body, res)
    }
    if (method === "DELETE") return api.api_account_delete(ctx, id, res)
  }
  const key = /^\/api\/keys\/([^/]+)(\/rotate)?$/.exec(path)
  if (key) {
    const id = decodeURIComponent(key[1])
    if (key[2] && method === "POST") return api.api_key_rotate(ctx, id, res)
    if (method === "PATCH") {
      const body = await json_body(req)
      return api.api_key_patch(ctx, id, body, res)
    }
    if (method === "DELETE") return api.api_key_delete(ctx, id, res)
  }
  send_json(res, 404, { error: "not found" })
}

const config = load_config()
const log = create_logger(config.log_dir)
const db = open_db(config.db_file)
const migrated = migrate_from_files(db, config)
const settings = new Settings(db)
settings.apply_to_config(config)
const store = new Store(db)
const stats = new Stats(db)
const keys = new Keys(db)
const logs = new RequestLogs(db, config.log_keep_days)
const limiter = new RateLimiter(config, stats)
const proxies = new Proxies(db)
install_proxy_fetch()
const plugin = await create_plugin({ store, log, config })
const account_gate = new AccountGate(config.account_concurrency)
const ctx: Ctx = { config, log, store, stats, keys, logs, limiter, account_gate, plugin, proxies, settings }
proxies.rebind(store)

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost")
    const path = url.pathname
    if (path === "/v1/chat/completions" && req.method === "POST") return await handle_chat(ctx, req, res)
    if (path === "/v1/models" && req.method === "GET") return await handle_models(ctx, req, res)
    if (path === "/health" && req.method === "GET") return send_json(res, 200, { ok: true })
    if (path === "/v1" || path.startsWith("/v1/")) return send_json(res, 404, error_body(404, null, `unsupported endpoint ${path}`))
    if (path.startsWith("/api/")) return await handle_api(ctx, req, res, url)
    return serve_static(ctx, req, res, path)
  } catch (e: any) {
    log.error(e?.stack ?? String(e))
    if (!res.headersSent) send_json(res, 500, { error: e?.message ?? String(e) })
    else res.end()
  }
})

if (migrated.length) log.info(`migrated legacy files to sqlite: ${migrated.join(", ")}`)
if (config.config_warning) log.warn(config.config_warning)
if (config.admin_password === "gemini2api") log.warn("admin_password is the default value; change it in config.yaml")
if (config.session_secret === "change-this-secret") log.warn("session_secret is the default value; change it in config.yaml")

server.listen(config.port, config.host, () => {
  log.info(`gemini-web2api listening on ${config.host}:${config.port}`)
  process.stdout.write(`gemini-web2api listening on http://${config.host}:${config.port}\n`)
})

setInterval(() => logs.cleanup(), 3600_000).unref?.()

function flush_all() {
  try {
    store.flush_now()
  } catch {}
  try {
    keys.flush_now()
  } catch {}
  try {
    stats.flush_now()
  } catch {}
  try {
    proxies.flush_now()
  } catch {}
}

process.on("exit", flush_all)

process.on("SIGINT", () => {
  flush_all()
  server.close(() => process.exit(0))
})
process.on("SIGTERM", () => {
  flush_all()
  server.close(() => process.exit(0))
})
