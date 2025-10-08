import assert from "node:assert/strict"
import test from "node:test"
import { enqueue, lookup } from "../../src/jobs.ts"
import { submission } from "../../src/submission.ts"
import { begin, complete, receive } from "../../src/delivery.ts"
import { GROUP } from "../../src/store.ts"
import { lab } from "./fixture.ts"

test("a successful result and acknowledgement commit together exactly once", async t => {
  const { store } = await lab(t)
  await enqueue(store, submission("jobs", "k", { prompt: "echo me" }))
  const [delivery] = await receive(store, "alice", 1)
  assert.ok(delivery)
  assert.deepEqual(await receive(store, "bob", 1), [])
  assert.equal(await begin(store, { ...delivery, worker: "bob" }), null)
  const lease = await begin(store, delivery)
  assert.equal(lease?.prompt, "echo me")
  assert.equal(lease.attempt, 1)
  assert.equal((await store.db.xPending(store.names.ready, GROUP)).pending, 1)
  assert.equal(await complete(store, lease, "first"), true)
  assert.equal(await complete(store, lease, "second"), null)
  const record = await lookup(store, lease.id)
  assert.equal(record?.job.output, "first")
  assert.deepEqual(record.events.map(e => e.type), ["submitted", "started", "succeeded"])
  assert.equal((await store.db.xPending(store.names.ready, GROUP)).pending, 0)
  assert.equal(await store.db.xLen(store.names.ready), 0)
})
