import { test, expect } from "bun:test"
import { parse_google_cookie_groups } from "../lib/cookie_import.ts"

function cookie_rows(psid: string, extra: Record<string, string> = {}) {
  const map: Record<string, string> = { "__Secure-1PSID": psid, SAPISID: "sap_" + psid, ...extra }
  return Object.entries(map).map(([name, value]) => ({
    name, value, domain: ".google.com", path: "/", secure: true, httpOnly: true,
  }))
}

test("parse single array and nested arrays into separated cookie groups", () => {
  const single = parse_google_cookie_groups(JSON.stringify(cookie_rows("psid1")))
  expect(single).toHaveLength(1)
  expect(single[0]["__Secure-1PSID"]).toBe("psid1")

  const nested = parse_google_cookie_groups(JSON.stringify([
    cookie_rows("psid_a", { NID: "n_a" }),
    cookie_rows("psid_b", { NID: "n_b" }),
  ]))
  expect(nested).toHaveLength(2)
  expect(nested[0]["__Secure-1PSID"]).toBe("psid_a")
  expect(nested[1]["__Secure-1PSID"]).toBe("psid_b")
  expect(nested[0].NID).toBe("n_a")
  expect(nested[1].NID).toBe("n_b")
})

test("parse concatenated arrays and same-PSID chunks without clobbering PSID", () => {
  const a = JSON.stringify(cookie_rows("psid_1"))
  const b = JSON.stringify(cookie_rows("psid_2"))
  const two = parse_google_cookie_groups(a + "\n" + b)
  expect(two).toHaveLength(2)
  expect(two.map((g) => g["__Secure-1PSID"])).toEqual(["psid_1", "psid_2"])

  const rows = cookie_rows("psid_same", { NID: "n2" })
  const two_arrays_same_psid = JSON.stringify([rows[0], { ...rows[1], value: "sap_new" }, rows[2]])
  const merged = parse_google_cookie_groups(two_arrays_same_psid)
  expect(merged).toHaveLength(1)
  expect(merged[0].SAPISID).toBe("sap_new")
})

test("brackets inside string values do not break multi-array splitting", () => {
  const rows1 = cookie_rows("psid_str1", { COMPASS: "a[0]b]c[d]" })
  const rows2 = cookie_rows("psid_str2", { COMPASS: "[bracket]text" })
  const groups = parse_google_cookie_groups(JSON.stringify(rows1) + "\n" + JSON.stringify(rows2))
  expect(groups).toHaveLength(2)
  expect(groups[0].COMPASS).toBe("a[0]b]c[d]")
  expect(groups[1].COMPASS).toBe("[bracket]text")
})

test("invalid shapes and missing required cookies are rejected", () => {
  expect(() => parse_google_cookie_groups("{}")).toThrow()
  expect(() => parse_google_cookie_groups("[{\"name\":\"SAPISID\",\"value\":\"x\",\"domain\":\".google.com\"}]")).toThrow("__Secure-1PSID")
  expect(() => parse_google_cookie_groups("[{\"name\":\"__Secure-1PSID\",\"value\":\"x\",\"domain\":\".google.com\"}]")).toThrow("SAPISID")
  expect(() => parse_google_cookie_groups(JSON.stringify(cookie_rows("p1")) + "\n[{" )).toThrow("括号未闭合")
})
