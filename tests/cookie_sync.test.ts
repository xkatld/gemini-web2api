import { test, expect } from "bun:test"
import { create_cookie_sync } from "../lib/cookie_sync.ts"
import { open_db } from "../lib/db.ts"
import { Store } from "../lib/store.ts"
import { sleep } from "./helpers.ts"

test("concurrent RotateCookies calls share one network request and broadcast cookies", async () => {
  let rotate_calls = 0
  const base_fetch = async (input: any, init: any = {}) => {
    const url = String(input)
    if (url.includes("RotateCookies")) {
      rotate_calls++
      await sleep(30)
      const h = new Headers()
      h.append("set-cookie", "__Secure-1PSIDTS=ts_fresh; Path=/; Secure; HttpOnly")
      h.append("set-cookie", "SIDCC=sidcc_fresh; Path=/; Secure")
      return new Response("[]", { status: 200, headers: h })
    }
    return new Response("<html></html>", { status: 200 })
  }
  const sync_fetch = create_cookie_sync(base_fetch)
  const init = { method: "POST", headers: { cookie: "__Secure-1PSID=psid_group_1; __Secure-1PSIDTS=ts_old" } }
  const results = await Promise.all(Array.from({ length: 10 }, () => sync_fetch("https://accounts.google.com/RotateCookies", { ...init })))
  expect(rotate_calls).toBe(1)
  for (const res of results) {
    expect(res.status).toBe(200)
    expect(res.headers.getSetCookie().join(";")).toContain("__Secure-1PSIDTS=ts_fresh")
  }

  let next_cookie_header = ""
  const fetch_impl2 = create_cookie_sync(async (input: any, init: any = {}) => {
    const h = new Headers()
    h.append("set-cookie", "__Secure-1PSIDTS=ts_v2; Path=/")
    if (String(input).includes("RotateCookies")) return new Response("[]", { headers: h })
    next_cookie_header = String(init?.headers?.cookie ?? "")
    return new Response("<html></html>")
  })
  await fetch_impl2("https://accounts.google.com/RotateCookies", init)
  await fetch_impl2("https://gemini.google.com/u/2/app", { headers: { cookie: "__Secure-1PSID=psid_group_1; __Secure-1PSIDTS=ts_old; OSID=keep_osid" } })
  expect(next_cookie_header).toContain("__Secure-1PSIDTS=ts_v2")
  expect(next_cookie_header).toContain("OSID=keep_osid")
})

test("store save_auth syncs rotation cookies to sibling accounts without touching OSID or accountId", () => {
  const db = open_db(":memory:")
  const store = new Store(db)
  for (const [id, osid] of [["a@example.com", "osid_a"], ["b@example.com", "osid_b"], ["c@example.com", "osid_c"]]) {
    const psid = id === "c@example.com" ? "different_psid" : "shared_psid"
    store.upsert({ type: "oauth", accountId: id, account_id: id, access: JSON.stringify({ cookies: { "__Secure-1PSID": psid, "__Secure-1PSIDTS": "ts_old", OSID: osid } }), refresh: "" })
  }
  store.save_auth({ accountId: "a@example.com", access: JSON.stringify({ cookies: { "__Secure-1PSID": "shared_psid", "__Secure-1PSIDTS": "ts_new", SIDCC: "sid_new" } }) })

  const reloaded = new Store(db)
  const b = reloaded.list().find((a) => a.account_id === "b@example.com")!
  const c = reloaded.list().find((a) => a.account_id === "c@example.com")!
  const b_cookies = JSON.parse(b.auth.access).cookies
  const c_cookies = JSON.parse(c.auth.access).cookies
  expect(b_cookies["__Secure-1PSIDTS"]).toBe("ts_new")
  expect(b_cookies.SIDCC).toBe("sid_new")
  expect(b_cookies.OSID).toBe("osid_b")
  expect(b.auth.accountId).toBe("b@example.com")
  expect(c_cookies["__Secure-1PSIDTS"]).toBe("ts_old")
})
