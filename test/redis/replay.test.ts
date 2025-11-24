import test from "node:test"
import assert from "node:assert/strict"
import { ChatError } from "../../src/chat.ts"
import { begin, complete, receive } from "../../src/delivery.ts"
import { enqueue, lookup } from "../../src/jobs.ts"
import { deadLetters, fail, replay } from "../../src/retry.ts"
import { submission } from "../../src/submission.ts"
import { lab } from "./fixture.ts"

test("only one caller can replay a dead job, preserving history and key binding", async t => {
  const { store, config } = await lab(t)
  const request = submission("jobs", "one", { prompt: "again" })
  await enqueue(store, request)
  const [item] = await receive(store, "alice", 1)
  assert.ok(item)
  assert.equal(await replay(store, item.id), false)
  const lost = await begin(store, item)
  assert.ok(lost)
  await fail(store, lost, new ChatError("http_400", false), config)
  assert.deepEqual(await deadLetters(store), [item.id])
  assert.deepEqual(await Promise.all([replay(store, item.id), replay(store, item.id)]), [true, false])
  assert.deepEqual(await deadLetters(store), [])
  assert.deepEqual(await enqueue(store, request), { ids: [item.id], deduplicated: true })
  const [again] = await receive(store, "alice", 1)
  assert.ok(again)
  const fresh = await begin(store, again)
  assert.equal(fresh?.attempt, 1)
  assert.equal(await complete(store, lost, "stale"), null)
  assert.ok(await complete(store, fresh, "ok"))
  const state = await lookup(store, item.id)
  assert.equal(state?.job.replays, 1)
  assert.equal(state.job.output, "ok")
  assert.deepEqual(state.events.map(e => e.type),
    ["submitted", "started", "dead", "replayed", "started", "succeeded"])
  assert.equal(await replay(store, "missing"), null)
})
