import assert from "node:assert/strict"
import test from "node:test"
import { begin, complete, receive, recover, renew } from "../../src/delivery.ts"
import { enqueue, lookup } from "../../src/jobs.ts"
import { GROUP } from "../../src/store.ts"
import { submission } from "../../src/submission.ts"
import { lab } from "./fixture.ts"

test("stale heartbeat and stale completion both fail even before replacement starts", async t => {
  const { store } = await lab(t)
  await enqueue(store, submission("jobs", "k", { prompt: "once" }))
  const [item] = await receive(store, "alice", 1)
  assert.ok(item)
  const old = await begin(store, item)
  assert.ok(old)
  assert.equal(await renew(store, old), true)
  assert.equal((await recover(store, "bob", 1, 60_000)).items.length, 0)
  const scan = await recover(store, "bob", 1, 0)
  const [claimed] = scan.items
  assert.ok(claimed)
  assert.equal(await renew(store, old), null)
  assert.equal(await complete(store, old, "stale"), null)
  assert.equal((await store.db.xPending(store.names.ready, GROUP)).pending, 1)
  const replacement = await begin(store, claimed)
  assert.equal(replacement?.attempt, 2)
  assert.equal(await complete(store, replacement, "fresh"), true)
  assert.equal((await lookup(store, old.id))?.job.output, "fresh")
})

test("a repeated consumer name cannot authorize a stale attempt", async t => {
  const { store } = await lab(t)
  await enqueue(store, submission("jobs", "k", { prompt: "same consumer" }))
  const [item] = await receive(store, "alice", 1)
  assert.ok(item)
  const old = await begin(store, item)
  assert.ok(old)
  const [claimed] = (await recover(store, "alice", 1, 0)).items
  assert.ok(claimed)
  const fresh = await begin(store, claimed)
  assert.ok(fresh)
  assert.equal(await complete(store, old, "stale"), null)
  assert.equal(await renew(store, old), null)
  assert.equal(await complete(store, fresh, "fresh"), true)
  assert.equal((await lookup(store, old.id))?.job.output, "fresh")
})

test("an empty recovery page can have a nonzero cursor and an eligible entry beyond it", async t => {
  const { store } = await lab(t)
  const prompts = Array.from({ length: 12 }, (_, i) => "item " + i)
  await enqueue(store, submission("batches", "page", { prompts }))
  const pending = await receive(store, "alice", 12)
  const last = pending.at(-1)
  assert.ok(last)
  await store.db.sendCommand(["XCLAIM", store.names.ready, GROUP, "alice", "0",
    last.streamId, "IDLE", "90000", "JUSTID"])
  const page = await recover(store, "bob", 1, 60_000)
  assert.equal(page.items.length, 0)
  assert.notEqual(page.cursor, "0-0")
  const next = await recover(store, "bob", 1, 60_000, page.cursor)
  assert.equal(next.items[0]?.id, last.id)
})
