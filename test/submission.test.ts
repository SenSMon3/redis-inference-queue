import test from "node:test"
import assert from "node:assert/strict"
import { InvalidSubmission, submission } from "../src/submission.ts"

test("deduplication distinguishes whitespace, batch order and endpoint semantics", () => {
  const single = submission("jobs", "abc", { prompt: "first" })
  assert.equal(single.fingerprint, submission("jobs", "abc", { prompt: "first" }).fingerprint)
  assert.notEqual(single.fingerprint, submission("jobs", "abc", { prompt: " first" }).fingerprint)
  assert.notEqual(single.fingerprint, submission("batches", "abc", { prompts: ["first"] }).fingerprint)
  assert.notEqual(submission("batches", "k", { prompts: ["a", "b"] }).fingerprint,
    submission("batches", "k", { prompts: ["b", "a"] }).fingerprint)
})

test("rejects arbitrary destinations, invalid UTF-8 and unsupported sizes", () => {
  for (const body of [null, [], { prompt: "ok", url: "https://example.org" },
    { prompt: "  " }, { prompt: 9 }, { prompt: "\ud800" }, { prompt: "风".repeat(2731) }]) {
    assert.throws(() => submission("jobs", "abc", body), InvalidSubmission)
  }
  for (const prompts of [[], Array(33).fill("x"), [0], "foo"]) {
    assert.throws(() => submission("batches", "abc", { prompts }), InvalidSubmission)
  }
  for (const key of ["", " ", "a".repeat(129), "a,b", undefined]) {
    assert.throws(() => submission("jobs", key, { prompt: "ok" }), InvalidSubmission)
  }
})
