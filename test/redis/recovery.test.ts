import assert from "node:assert/strict"
import test from "node:test"
import { ChatError } from "../../src/chat.ts"
import { begin, complete, receive, recover, renew } from "../../src/delivery.ts"
import { enqueue, lookup } from "../../src/jobs.ts"
import { fail } from "../../src/retry.ts"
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

test("a same-name claim fences the old lease before the replacement starts", async t => {
  const { store, config } = await lab(t)
  await enqueue(store, submission("jobs", "k", { prompt: "same owner" }))
  const [item] = await receive(store, "alice", 1)
  assert.ok(item)
  const old = await begin(store, item)
  assert.ok(old)
  assert.ok(await renew(store, old))
  const [claimed] = (await recover(store, "alice", 1, 0)).items
  assert.ok(claimed)
  assert.deepEqual(await Promise.all([
    renew(store, old),
    complete(store, old, "late"),
    fail(store, old, new ChatError("http_503", true), config)
  ]), [null, null, null])
  const fresh = await begin(store, claimed)
  assert.equal(fresh?.attempt, 2)
  assert.equal(await begin(store, claimed), null)
  const active = await lookup(store, item.id)
  assert.ok(active && !("startedDelivery" in active.job))
  assert.ok(await complete(store, fresh, "fresh"))
  assert.deepEqual((await lookup(store, item.id))?.events.map(event => event.type),
    ["submitted", "started", "reclaimed", "succeeded"])
})

test("only the most recent delivery can start, even if earlier workers died before begin", async t => {
  const { store } = await lab(t)
  await enqueue(store, submission("jobs", "k", { prompt: "wait" }))
  const [initial] = await receive(store, "alice", 1)
  const [previous] = (await recover(store, "alice", 1, 0)).items
  const [current] = (await recover(store, "alice", 1, 0)).items
  assert.ok(initial && previous && current)
  assert.equal(await begin(store, initial), null)
  assert.equal(await begin(store, previous), null)
  const lease = await begin(store, current, 1)
  assert.equal(lease?.attempt, 1)
  assert.ok(await complete(store, lease, "one call"))
})

test("duplicate begin cannot spend another attempt or bury a live last attempt", async t => {
  const { store } = await lab(t)
  await enqueue(store, submission("jobs", "k", { prompt: "once" }))
  const [item] = await receive(store, "alice", 1)
  assert.ok(item)
  const starts = await Promise.all([begin(store, item, 1), begin(store, item, 1)])
  assert.equal(starts.filter(Boolean).length, 1)
  const lease = starts.find(start => start !== null)
  assert.ok(lease)
  assert.equal(await renew(store, lease), true)
  assert.equal(await complete(store, lease, "ok"), true)
  const record = await lookup(store, item.id)
  assert.equal(record?.job.attempts, 1)
  assert.deepEqual(record.events.map(event => event.type), ["submitted", "started", "succeeded"])
})

test("a deleted pending entry is counted once without losing its live neighbor", async t => {
  const { store } = await lab(t)
  await enqueue(store, submission("batches", "page", { prompts: ["missing", "live"] }))
  const [missing, live] = await receive(store, "alice", 2)
  assert.ok(missing && live)
  await store.db.xDel(store.names.ready, missing.streamId)
  const { items } = await recover(store, "bob", 2, 0)
  assert.deepEqual(items.map(item => item.id), [live.id])
  assert.ok(items[0])
  const lease = await begin(store, items[0])
  assert.ok(lease)
  assert.ok(await complete(store, lease, "ok"))
  assert.deepEqual((await recover(store, "bob", 2, 0)).items, [])
  assert.equal(await store.db.hGet(store.names.counts, "missingEntries"), "1")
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
