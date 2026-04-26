import test from "node:test"
import assert from "node:assert/strict"
import { begin, complete, recover, receive } from "../../src/delivery.ts"
import { announce, health, withdraw } from "../../src/health.ts"
import { enqueue } from "../../src/jobs.ts"
import { submission } from "../../src/submission.ts"
import { lab } from "./fixture.ts"

test("queue depth separates fresh from pending work and excludes expired workers", async t => {
  const { store } = await lab(t)
  await store.db.zAdd(store.names.workers, { value: "ghost", score: 0 })
  await announce(store, "one")
  await enqueue(store, submission("batches", "k", { prompts: ["a", "b"] }))
  await receive(store, "one", 1)
  assert.deepEqual((await health(store)).queue, { ready: 1, pending: 1, workers: 1, delayed: 0, dead: 0 })
  await withdraw(store, "one")
  const [item] = (await recover(store, "two", 1, 0)).items
  assert.ok(item)
  const lease = await begin(store, item)
  assert.ok(lease)
  await complete(store, lease, "ok")
  const snapshot = await health(store)
  assert.deepEqual(snapshot.queue, { ready: 1, pending: 0, workers: 0, delayed: 0, dead: 0 })
  assert.equal(snapshot.totals.submitted, 2)
  assert.equal(snapshot.totals.succeeded, 1)
})
