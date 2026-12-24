import { test, expect } from "bun:test"
import { models_of, invalidate_models_cache } from "../lib/proxy.ts"
import { cache_metrics_view, reset_cache_metrics, wrap_session_token_metrics } from "../lib/cache_metrics.ts"
import { api_overview } from "../lib/api.ts"
import { make_ctx } from "./helpers.ts"

test("models cache records hit rate and invalidates on demand", async () => {
  reset_cache_metrics()
  invalidate_models_cache()
  let google_calls = 0
  const { ctx } = make_ctx()
  ctx.plugin.provider.models = async () => {
    google_calls++
    return { "gemini-auto": { name: "Auto", limit: { context: 128000, output: 32768 } } }
  }
  await models_of(ctx, true)
  const first_calls = google_calls
  expect(first_calls).toBe(3)
  for (let i = 0; i < 19; i++) await models_of(ctx)
  expect(google_calls).toBe(first_calls)
  let snap = cache_metrics_view()
  expect(snap.models.hits).toBe(19)
  expect(snap.models.misses).toBe(1)
  expect(snap.models.hit_rate).toBe(95)

  invalidate_models_cache()
  await models_of(ctx)
  expect(google_calls).toBe(first_calls * 2)
  expect(cache_metrics_view().models.misses).toBe(2)

  let captured: any = null
  const fake_res = { writeHead() {}, end(body: string) { captured = JSON.parse(body) } }
  api_overview(ctx, fake_res as any)
  expect(captured.cache.models.hit_rate).toBe(90.5)
  expect(captured.cache.models.misses).toBe(2)
})

test("token cache metrics wrap distinguishes fresh cache from page fetch", async () => {
  reset_cache_metrics()
  const session: any = {
    tok: null, tokAt: 0,
    tokens: async () => session.tok ?? { at: "t1" },
  }
  wrap_session_token_metrics(session)
  wrap_session_token_metrics(session)
  await session.tokens()
  session.tok = { at: "t1" }
  session.tokAt = Date.now()
  await session.tokens()
  await session.tokens()
  const snap = cache_metrics_view()
  expect(snap.tokens.misses).toBe(1)
  expect(snap.tokens.hits).toBe(2)
  expect(snap.tokens.hit_rate).toBeCloseTo(66.7, 1)
})
