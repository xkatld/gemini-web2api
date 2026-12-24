const TOKEN_FRESH_MS = 15 * 60_000

const state = {
  models: { hits: 0, misses: 0, last_refresh_ms: 0 },
  tokens: { hits: 0, misses: 0 },
}

function rate_of(hits: number, misses: number): number | null {
  const total = hits + misses
  return total > 0 ? Math.round((hits / total) * 1000) / 10 : null
}

export function record_model_cache(hit: boolean) {
  if (hit) state.models.hits++
  else state.models.misses++
}

export function record_model_refresh(ms: number) {
  state.models.last_refresh_ms = ms
}

export function record_token_cache(hit: boolean) {
  if (hit) state.tokens.hits++
  else state.tokens.misses++
}

export function reset_cache_metrics() {
  state.models = { hits: 0, misses: 0, last_refresh_ms: 0 }
  state.tokens = { hits: 0, misses: 0 }
}

export function cache_metrics_view() {
  return {
    models: {
      ...state.models,
      total: state.models.hits + state.models.misses,
      hit_rate: rate_of(state.models.hits, state.models.misses),
    },
    tokens: {
      ...state.tokens,
      total: state.tokens.hits + state.tokens.misses,
      hit_rate: rate_of(state.tokens.hits, state.tokens.misses),
    },
  }
}

export function wrap_session_token_metrics(session: any) {
  if (!session || typeof session.tokens !== "function" || session.__token_metrics_wrapped) return
  const original = session.tokens.bind(session)
  session.tokens = (...args: any[]) => {
    const age = Date.now() - Number(session.tokAt ?? 0)
    const fresh = !!(session.tok && age < TOKEN_FRESH_MS)
    record_token_cache(fresh)
    return original(...args)
  }
  session.__token_metrics_wrapped = true
}
