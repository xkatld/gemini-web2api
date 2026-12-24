import { createPlugin } from "../vendor/gemini-web/index.mjs"
import { MODEL_POLICY } from "./model_policy.ts"
import { create_cookie_sync } from "./cookie_sync.ts"
import { wrap_session_token_metrics } from "./cache_metrics.ts"
import type { Config, Logger } from "./types.ts"
import type { Store } from "./store.ts"

export async function create_plugin({ store, log, config }: { store: Store; log: Logger; config: Config }): Promise<any> {
  const client = {
    auth: {
      set: async ({ body }: { body: any }) => {
        store.save_auth(body)
      },
    },
    app: {
      log: async (entry: any) => {
        const body = entry?.body ?? entry ?? {}
        if (body.message) log.error(body.message)
      },
    },
  }
  process.env.GEMINI_WEB_LOGIN_TIMEOUT_MIN = String(config.gemini_login_timeout_minutes || 8)
  const proxied_fetch = (input: any, init?: any) => globalThis.fetch(input, init)
  const fetch_impl = create_cookie_sync(proxied_fetch)
  return createPlugin({
    client,
    fetchImpl: fetch_impl,
    cdpURL: String(config.gemini_cdp_url || "").trim(),
    modelPolicy: MODEL_POLICY,
    onSessionCreated: wrap_session_token_metrics,
  })
}
