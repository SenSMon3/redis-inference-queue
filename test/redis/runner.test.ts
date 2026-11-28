import assert from "node:assert/strict"
import { once } from "node:events"
import { createServer, type ServerResponse } from "node:http"
import test from "node:test"
import { setTimeout as sleep } from "node:timers/promises"
import { ClientClosedError } from "@redis/client"
import { modelDouble } from "../../examples/mock-server.ts"
import { begin, complete, receive, recover } from "../../src/delivery.ts"
import { health } from "../../src/health.ts"
import { enqueue, lookup } from "../../src/jobs.ts"
import { runWorker } from "../../src/runner.ts"
import { submission } from "../../src/submission.ts"
import { connect, GROUP } from "../../src/store.ts"
import { lab } from "./fixture.ts"

test("losing a lease closes a stalled response body and frees the only slot for the next job",
  { timeout: 10_000 }, async t => {
    let stalled: ServerResponse | undefined
    const server = createServer((request, response) => {
      request.resume()
      if (!stalled) {
        stalled = response
        response.write('{"choices":')
        return
      }
      response.end(JSON.stringify({ choices: [{ message: { content: "second answer" } }] }))
    }).listen(0, "127.0.0.1")
    await once(server, "listening")
    t.after(() => { server.close(); server.closeAllConnections() })
    const address = server.address()
    assert.ok(address && typeof address !== "string")
    const { store, config } = await lab(t, {
      concurrency: 1, visibilityMs: 600, timeoutMs: 30_000,
      endpoint: "http://127.0.0.1:" + address.port + "/chat/completions"
    })
    const batch = await enqueue(store, submission("batches", "k", { prompts: ["first", "second"] }))
    assert.ok(batch)
    const [first, second] = batch.ids
    assert.ok(first && second)
    const stop = new AbortController()
    const callbacks: string[] = []
    const started = once(server, "request", { signal: AbortSignal.timeout(3000) })
    const worker = runWorker(store, config, {
      consumer: "alice", signal: stop.signal, afterChat: lease => { callbacks.push(lease.id) }
    })
    try {
      await started
      assert.ok(stalled)
      const [claimed] = (await recover(store, "bob", 1, 0)).items
      assert.equal(claimed?.id, first)
      const replacement = await begin(store, claimed)
      assert.ok(replacement)
      assert.ok(await complete(store, replacement, "first answer"))
      const until = Date.now() + 3000
      while ((!stalled.destroyed || (await health(store)).totals.succeeded !== 2) && Date.now() < until) {
        await sleep(20)
      }
      assert.ok(stalled.destroyed, "the stale request is still holding the slot")
      assert.equal((await lookup(store, first))?.job.output, "first answer")
      assert.equal((await lookup(store, second))?.job.output, "second answer")
      assert.deepEqual(callbacks, [second])
      assert.equal((await health(store)).totals.retrying, 0)
    } finally {
      stop.abort()
      server.closeAllConnections()
      await worker
    }
  })

test("a Redis disconnect during renewal interrupts fetch and leaves the entry recoverable",
  { timeout: 8000 }, async t => {
    const { store, config } = await lab(t, { concurrency: 1, visibilityMs: 300, timeoutMs: 3000 })
    const peer = await connect(config)
    t.after(peer.close)
    let reason: unknown
    t.mock.method(globalThis, "fetch", async (_url: unknown, init?: RequestInit) => {
      const signal = init?.signal
      assert.ok(signal)
      peer.close()
      await once(signal, "abort")
      reason = signal.reason
      throw reason
    })
    const job = await enqueue(store, submission("jobs", "k", { prompt: "interrupted" }))
    assert.ok(job?.ids[0])
    await assert.rejects(runWorker(peer, config, { signal: t.signal }), ClientClosedError)
    assert.ok(reason instanceof DOMException && reason.name === "AbortError")
    const [claimed] = (await recover(store, "bob", 1, 0)).items
    assert.equal(claimed?.id, job.ids[0])
    const next = await begin(store, claimed)
    assert.equal(next?.attempt, 2)
    assert.ok(await complete(store, next, "recovered"))
    assert.deepEqual((await lookup(store, next.id))?.events.map(e => e.type),
      ["submitted", "started", "reclaimed", "succeeded"])
  })

for (const phase of ["ZRANGEBYSCORE", "XAUTOCLAIM"]) {
  test("shutdown during " + phase + " drains only entries already acquired", { timeout: 5000 }, async t => {
    const { store, config } = await lab(t, { concurrency: 2, visibilityMs: 60_000 })
    const jobs = await enqueue(store, submission("batches", "k", { prompts: ["pending", "unread"] }))
    assert.ok(jobs?.ids[0] && jobs.ids[1])
    const [pending] = await receive(store, "previous", 1)
    assert.ok(pending)
    await store.db.sendCommand(["XCLAIM", store.names.ready, GROUP, "previous", "0",
      pending.streamId, "IDLE", "90000", "JUSTID"])

    const stop = new AbortController()
    const worker = {
      ...store,
      async run<T>(script: string, ...args: string[]) {
        const reply = await store.run<T>(script, ...args)
        // Deliver shutdown after Redis executed the command, before the worker sees its reply.
        if (script.includes(phase)) stop.abort()
        return reply
      }
    }
    const fetch = t.mock.method(globalThis, "fetch", async () =>
      Response.json({ choices: [{ message: { content: "drained" } }] }))
    await runWorker(worker, config, { signal: AbortSignal.any([stop.signal, t.signal]) })

    const claimed = phase === "XAUTOCLAIM"
    assert.ok(stop.signal.aborted)
    assert.equal(fetch.mock.callCount(), claimed ? 1 : 0)
    assert.equal((await lookup(store, jobs.ids[0]))?.job.output, claimed ? "drained" : undefined)
    assert.equal((await lookup(store, jobs.ids[1]))?.job.attempts, 0)
    assert.deepEqual((await health(store)).queue,
      { ready: 1, pending: claimed ? 0 : 1, delayed: 0, dead: 0, workers: 0 })
  })
}

test("shutdown drains an owned request and leaves the next entry unread", async t => {
  const { store, config } = await lab(t, { concurrency: 1 })
  const stop = new AbortController()
  const fetch = t.mock.method(globalThis, "fetch", async (_url: unknown, init?: RequestInit) => {
    stop.abort()
    init?.signal?.throwIfAborted()
    return Response.json({ choices: [{ message: { content: "drained" } }] })
  })
  const jobs = await enqueue(store, submission("batches", "k", { prompts: ["first", "second"] }))
  assert.ok(jobs?.ids[0] && jobs.ids[1])
  await runWorker(store, config, { signal: stop.signal })
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal((await lookup(store, jobs.ids[0]))?.job.output, "drained")
  assert.equal((await lookup(store, jobs.ids[1]))?.job.attempts, 0)
  assert.deepEqual((await health(store)).queue, { ready: 1, pending: 0, delayed: 0, dead: 0, workers: 0 })
})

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
