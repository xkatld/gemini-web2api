import { test, expect } from "bun:test"
import { make_ctx, start_chat_server, limiter_active_size, sleep } from "./helpers.ts"

async function post_chat(url: string, payload: any) {
  return fetch(url + "/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer test-key" },
    body: JSON.stringify(payload),
  })
}

function expect_drained(ctx: any) {
  expect(ctx.account_gate.total_active()).toBe(0)
  expect(limiter_active_size(ctx.limiter)).toBe(0)
}

test("short non-stream task returns 200 and releases gate and limiter", async () => {
  const { ctx, db } = make_ctx({
    upstream: async () => Response.json({
      id: "c1", object: "chat.completion",
      choices: [{ index: 0, message: { role: "assistant", content: "OK" }, finish_reason: "stop" }],
    }),
  })
  const server = await start_chat_server(ctx)
  try {
    const res = await post_chat(server.url, { model: "gemini-auto", stream: false, messages: [{ role: "user", content: "hi" }] })
    const data = await res.json()
    expect(res.status).toBe(200)
    expect(data.choices[0].message.content).toBe("OK")
    await sleep(30)
    expect_drained(ctx)
  } finally {
    await server.close()
    db.close()
  }
})

test("long task completes fully and slow task aborts within timeout window", async () => {
  let mode = "slow_ok"
  let saw_abort = false
  const { ctx, db } = make_ctx({
    request_timeout_seconds: 1,
    max_retries: 1,
    upstream: async (_auth, _url, init: any) => {
      if (mode === "slow_ok") {
        await sleep(700)
        const big = "x".repeat(60_000)
        return Response.json({ choices: [{ index: 0, message: { role: "assistant", content: big }, finish_reason: "stop" }] })
      }
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          saw_abort = true
          reject(Object.assign(new Error("aborted"), { name: "AbortError" }))
        }, { once: true })
      })
    },
  })
  ctx.config.request_timeout_seconds = 3
  const server = await start_chat_server(ctx)
  try {
    const ok_res = await post_chat(server.url, { model: "gemini-auto", stream: false, messages: [{ role: "user", content: "long ok" }] })
    const text = await ok_res.text()
    expect(ok_res.status).toBe(200)
    expect(text.length).toBeGreaterThan(59_000)
    expect_drained(ctx)

    ctx.config.request_timeout_seconds = 1
    mode = "slow_abort"
    const t0 = Date.now()
    const timeout_res = await post_chat(server.url, { model: "gemini-auto", stream: false, messages: [{ role: "user", content: "slow hang" }] })
    await timeout_res.text()
    const elapsed = Date.now() - t0
    expect(elapsed).toBeLessThan(3000)
    expect(timeout_res.status).toBe(504)
    expect(saw_abort).toBe(true)
    await sleep(50)
    expect_drained(ctx)
  } finally {
    await server.close()
    db.close()
  }
})

test("SSE stream forwards chunks with DONE marker and clean resources", async () => {
  const { ctx, db } = make_ctx({
    upstream: async () => {
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const enc = new TextEncoder()
          for (let i = 0; i < 5; i++) {
            controller.enqueue(enc.encode(`data: {"choices":[{"delta":{"content":"p${i}"}}]}\n\n`))
            await sleep(20)
          }
          controller.enqueue(enc.encode("data: [DONE]\n\n"))
          controller.close()
        },
      })
      return new Response(stream, { headers: { "content-type": "text/event-stream" } })
    },
  })
  const server = await start_chat_server(ctx)
  try {
    const t0 = Date.now()
    const res = await post_chat(server.url, { model: "gemini-auto", stream: true, messages: [{ role: "user", content: "stream" }] })
    expect(res.status).toBe(200)
    const reader = res.body!.getReader()
    let first_chunk_ms = 0, chunks = 0, full = ""
    const dec = new TextDecoder()
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if (!first_chunk_ms) first_chunk_ms = Date.now() - t0
      chunks++
      full += dec.decode(value)
    }
    expect(first_chunk_ms).toBeGreaterThan(0)
    expect(first_chunk_ms).toBeLessThan(200)
    expect(chunks).toBeGreaterThanOrEqual(5)
    expect(full).toContain("data: [DONE]")
    expect_drained(ctx)
  } finally {
    await server.close()
    db.close()
  }
})

test("client disconnect mid-stream aborts upstream quickly and records failure not success", async () => {
  let upstream_aborted = false
  const { ctx, db } = make_ctx({
    upstream: async (_auth, _url, init: any) => {
      init?.signal?.addEventListener("abort", () => { upstream_aborted = true }, { once: true })
      let timer: ReturnType<typeof setInterval> | null = null
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const enc = new TextEncoder()
          let n = 0
          timer = setInterval(() => {
            try {
              if (n++ < 60) controller.enqueue(enc.encode(`data: {"choices":[{"delta":{"content":"tok"}}]}\n\n`))
              else { if (timer) clearInterval(timer); controller.close() }
            } catch {
              if (timer) clearInterval(timer)
            }
          }, 30)
        },
        cancel() {
          if (timer) clearInterval(timer)
        },
      })
      return new Response(stream, { headers: { "content-type": "text/event-stream" } })
    },
  })
  const server = await start_chat_server(ctx)
  try {
    const res = await post_chat(server.url, { model: "gemini-auto", stream: true, messages: [{ role: "user", content: "long stream" }] })
    expect(res.status).toBe(200)
    const reader = res.body!.getReader()
    await reader.read()
    await reader.read()
    await reader.cancel()

    const deadline = Date.now() + 2000
    while (Date.now() < deadline) {
      if (upstream_aborted && ctx.account_gate.total_active() === 0 && limiter_active_size(ctx.limiter) === 0) break
      await sleep(20)
    }
    expect(upstream_aborted).toBe(true)
    expect_drained(ctx)
    const failed_logs = ctx.logs.query({ status: "error", page_size: 10 }).items as any[]
    expect(failed_logs.some((row) => row.error === "client_disconnected")).toBe(true)
    const ok_stream_logs = failed_logs.filter((row) => row.status === 200 && row.ok)
    expect(ok_stream_logs).toHaveLength(0)
  } finally {
    await server.close()
    db.close()
  }
})
