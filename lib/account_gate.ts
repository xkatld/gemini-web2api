type Waiter = {
  resolve: (release: () => void) => void
  reject: (err: Error) => void
  timer: ReturnType<typeof setTimeout> | null
  signal?: AbortSignal
  on_abort: (() => void) | null
  done: boolean
}

export class AccountGate {
  limit: number
  active: Map<string, number>
  queues: Map<string, Waiter[]>

  constructor(limit = 2) {
    this.limit = Math.max(1, Math.floor(Number(limit) || 1))
    this.active = new Map()
    this.queues = new Map()
  }

  inflight_of(account_id: string): number {
    return this.active.get(account_id) ?? 0
  }

  total_active(): number {
    let sum = 0
    for (const n of this.active.values()) sum += n
    return sum
  }

  acquire(account_id: string, signal?: AbortSignal, timeout_ms = 60000): Promise<() => void> {
    if (signal?.aborted) return Promise.reject(new Error("aborted"))
    if (this.inflight_of(account_id) < this.limit) {
      this.active.set(account_id, this.inflight_of(account_id) + 1)
      return Promise.resolve(this.make_release(account_id))
    }
    return new Promise((resolve, reject) => {
      const waiter: Waiter = { resolve, reject, timer: null, signal, on_abort: null, done: false }
      const cleanup = () => {
        if (waiter.timer) clearTimeout(waiter.timer)
        if (signal && waiter.on_abort) signal.removeEventListener("abort", waiter.on_abort)
      }
      if (timeout_ms > 0) {
        waiter.timer = setTimeout(() => {
          if (waiter.done) return
          waiter.done = true
          cleanup()
          this.remove_waiter(account_id, waiter)
          reject(new Error("account queue timeout"))
        }, timeout_ms)
      }
      if (signal) {
        waiter.on_abort = () => {
          if (waiter.done) return
          waiter.done = true
          cleanup()
          this.remove_waiter(account_id, waiter)
          reject(new Error("aborted"))
        }
        signal.addEventListener("abort", waiter.on_abort, { once: true })
      }
      const list = this.queues.get(account_id) ?? []
      list.push(waiter)
      this.queues.set(account_id, list)
    })
  }

  remove_waiter(account_id: string, waiter: Waiter) {
    const list = this.queues.get(account_id)
    if (!list) return
    const idx = list.indexOf(waiter)
    if (idx >= 0) list.splice(idx, 1)
    if (!list.length) this.queues.delete(account_id)
  }

  make_release(account_id: string): () => void {
    let released = false
    return () => {
      if (released) return
      released = true
      this.handoff_or_decrement(account_id)
    }
  }

  handoff_or_decrement(account_id: string) {
    const list = this.queues.get(account_id)
    while (list?.length) {
      const next = list.shift()!
      if (next.done) continue
      next.done = true
      if (next.timer) clearTimeout(next.timer)
      if (next.signal && next.on_abort) next.signal.removeEventListener("abort", next.on_abort)
      next.resolve(this.make_release(account_id))
      return
    }
    if (list && !list.length) this.queues.delete(account_id)
    const left = this.inflight_of(account_id) - 1
    if (left <= 0) this.active.delete(account_id)
    else this.active.set(account_id, left)
  }
}
