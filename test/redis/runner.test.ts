import assert from "node:assert/strict"
import test from "node:test"
import { setTimeout as sleep } from "node:timers/promises"
import { modelDouble } from "../../examples/mock-server.ts"
import { health } from "../../src/health.ts"
import { enqueue, lookup } from "../../src/jobs.ts"
import { runWorker } from "../../src/runner.ts"
import { submission } from "../../src/submission.ts"
import { connect } from "../../src/store.ts"
import { lab } from "./fixture.ts"

test("two live workers share a batch and protect slow calls across several visibility windows",
  { timeout: 15_000 }, async t => {
    const model = await modelDouble(0, 850)
    t.after(model.close)
    const { store, config } = await lab(t, {
      concurrency: 2, visibilityMs: 350, endpoint: model.base + "/chat/completions"
    })
    const prompts = ["a", "b", "c", "d", "e", "f"]
    const batch = await enqueue(store, submission("batches", "several", { prompts }))
    assert.ok(batch)
    const peer = await connect(config)
    const stop = new AbortController()
    const workers = [
      runWorker(store, config, { consumer: "one", signal: stop.signal }),
      runWorker(peer, config, { consumer: "two", signal: stop.signal })
    ]
    try {
      const until = Date.now() + 7000
      while ((await health(store)).totals.succeeded !== prompts.length && Date.now() < until) await sleep(25)
    } finally {
      stop.abort()
      await Promise.all(workers).finally(peer.close)
    }
    const final = await health(store)
    assert.equal(final.totals.succeeded, 6)
    assert.equal(final.totals.reclaimed, 0)
    assert.equal(final.queue.workers, 0)
    assert.equal(model.peak(), 4)
    for (const [index, id] of batch.ids.entries()) {
      const state = await lookup(store, id)
      assert.equal(state?.job.output, "Echo: " + prompts[index])
      assert.equal(state.job.attempts, 1)
    }
  })

test("a conflicting error envelope is dead-lettered once, without a stored output", async t => {
  const { store, config } = await lab(t, { concurrency: 1, maxAttempts: 3, retryMs: 50 })
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({
    error: { message: "upstream rejected the prompt" },
    choices: [{ message: { content: "this must not become an answer" } }]
  }))
  const batch = await enqueue(store, submission("jobs", "bad-response", { prompt: "test" }))
  const id = batch?.ids[0]
  assert.ok(id)
  const stop = new AbortController()
  const worker = runWorker(store, config, { signal: stop.signal })
  try {
    const until = Date.now() + 3000
    while ((await health(store)).queue.dead !== 1 && Date.now() < until) await sleep(20)
  } finally {
    stop.abort()
    await worker
  }
  const result = await lookup(store, id)
  assert.equal(result?.job.status, "dead")
  assert.equal(result.job.attempts, 1)
  assert.equal(result.job.error, "invalid_completion")
  assert.equal(result.job.output, undefined)
  assert.equal(fetch.mock.callCount(), 1)
  assert.deepEqual(result.events.map(event => event.type), ["submitted", "started", "dead"])
})
