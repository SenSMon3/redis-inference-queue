import assert from "node:assert/strict"
import test from "node:test"
import { setTimeout as sleep } from "node:timers/promises"
import { ChatError } from "../../src/chat.ts"
import { begin, receive, recover } from "../../src/delivery.ts"
import { enqueue, lookup } from "../../src/jobs.ts"
import { fail, promote } from "../../src/retry.ts"
import { GROUP } from "../../src/store.ts"
import { submission } from "../../src/submission.ts"
import { lab } from "./fixture.ts"

test("a retry leaves the PEL, becomes due on the Redis clock, then exhausts its budget", async t => {
  const { store, config } = await lab(t, { maxAttempts: 2, retryMs: 250 })
  await enqueue(store, submission("jobs", "k", { prompt: "try" }))
  const [item] = await receive(store, "alice", 1)
  assert.ok(item)
  const first = await begin(store, item)
  assert.ok(first)
  assert.equal(await fail(store, first, new ChatError("http_503", true), config), true)
  assert.equal(await promote(store, 8), 0)
  const record = await lookup(store, item.id)
  assert.equal(record?.job.status, "retrying")
  assert.equal(record.job.dueAt, record.job.updatedAt + config.retryMs)
  assert.equal((await store.db.xPending(store.names.ready, GROUP)).pending, 0)
  await sleep(config.retryMs + 20)
  assert.deepEqual(await Promise.all([promote(store, 1), promote(store, 1)]), [1, 0])
  const [next] = await receive(store, "bob", 1)
  assert.ok(next)
  assert.notEqual(next.streamId, item.streamId)
  const second = await begin(store, next)
  assert.equal(second?.attempt, 2)
  assert.equal(await fail(store, first, new ChatError("late", false), config), null)
  await fail(store, second, new ChatError("http_429", true), config)
  assert.equal((await lookup(store, item.id))?.job.status, "dead")
  assert.equal(await store.db.zCard(store.names.dead), 1)
  assert.equal(await store.db.zCard(store.names.delayed), 0)
})

test("a worker crash on the last attempt becomes a dead letter on the next claim", async t => {
  const { store } = await lab(t)
  await enqueue(store, submission("jobs", "k", { prompt: "crash" }))
  const [item] = await receive(store, "alice", 1)
  assert.ok(item)
  assert.ok(await begin(store, item, 1))
  const [stale] = (await recover(store, "bob", 1, 0)).items
  assert.ok(stale)
  assert.equal(await begin(store, stale, 1), null)
  assert.equal((await lookup(store, item.id))?.job.error, "lease_exhausted")
  assert.equal((await store.db.xPending(store.names.ready, GROUP)).pending, 0)
})
