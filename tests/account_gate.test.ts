import { test, expect } from "bun:test"
import { AccountGate } from "../lib/account_gate.ts"
import { candidates } from "../lib/pool.ts"
import { make_ctx, sleep } from "./helpers.ts"

test("AccountGate caps per-account concurrency and drains cleanly", async () => {
  const gate = new AccountGate(2)
  let running = 0, peak = 0, completed = 0
  await Promise.all(Array.from({ length: 20 }, async () => {
    const release = await gate.acquire("acct-1")
    running++
    peak = Math.max(peak, running)
    await sleep(15)
    running--
    release()
    completed++
  }))
  expect(completed).toBe(20)
  expect(peak).toBe(2)
  expect(gate.total_active()).toBe(0)
})

test("AccountGate queue timeout and abort do not leak slots or block later callers", async () => {
  const gate = new AccountGate(1)
  const release_first = await gate.acquire("acct-1")
  await expect(gate.acquire("acct-1", undefined, 40)).rejects.toThrow("account queue timeout")

  const controller = new AbortController()
  setTimeout(() => controller.abort(), 30)
  await expect(gate.acquire("acct-1", controller.signal, 5000)).rejects.toThrow("aborted")

  release_first()
  expect(gate.total_active()).toBe(0)
  const next_release = await gate.acquire("acct-1", undefined, 100)
  next_release()
  next_release()
  expect(gate.total_active()).toBe(0)
})

test("candidates prefers lower inflight and excludes guest for non-auto models", () => {
  const { ctx } = make_ctx()
  ctx.store.upsert({ type: "oauth", accountId: "anonymous", access: "anonymous", refresh: "" })
  const all = ctx.store.list()
  for (const a of all) {
    a.stats.last_used = a.account_id === "a2@example.com" ? 0 : 1000
    a.stats.requests = 0
  }
  const ranked = candidates(ctx.store, Date.now(), "", {
    model: "gemini-3.1-pro",
    inflight_of: (id) => (id === all.find((x) => x.account_id === "a2@example.com")?.id ? 3 : 0),
  })
  const emails = ranked.map((a) => a.account_id)
  expect(emails).not.toContain("anonymous")
  expect(emails[0]).not.toBe("a2@example.com")
  expect(emails).toHaveLength(3)
})
