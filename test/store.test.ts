import test from "node:test"
import assert from "node:assert/strict"
import { keys } from "../src/store.ts"

test("keys for one queue share a Redis hash tag and do not overlap other namespaces", () => {
  const names = Object.values(keys("lab"))
  assert.equal(names.length, new Set(names).size)
  for (const name of names) assert.ok(name.startsWith("riq:{lab}:"))
  assert.ok(Object.values(keys("lab2")).every(name => !names.includes(name)))
})
