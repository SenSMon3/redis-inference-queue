import assert from "node:assert/strict"
import test from "node:test"
import { enqueue, lookup } from "../../src/jobs.ts"
import { submission } from "../../src/submission.ts"
import { connect } from "../../src/store.ts"
import { lab } from "./fixture.ts"

test("concurrent clients publish an identical batch once and preserve input order", async t => {
  const { store, config } = await lab(t)
  const peer = await connect(config)
  t.after(peer.close)
  const batch = submission("batches", "k", { prompts: ["sun", "雨", "sun"] })
  const receipts = await Promise.all(Array.from({ length: 32 }, (_, i) => enqueue(i % 2 ? store : peer, batch)))
  const winner = receipts.find(r => r?.deduplicated === false)
  assert.ok(winner)
  assert.equal(receipts.filter(r => !r?.deduplicated).length, 1)
  for (const r of receipts) assert.deepEqual(r?.ids, winner.ids)
  assert.equal(new Set(winner.ids).size, 3)
  const entries = await store.db.xRange(store.names.ready, "-", "+")
  assert.deepEqual(entries.map(entry => entry.message.job), winner.ids)
  for (const id of winner.ids) {
    const record = await lookup(store, id)
    assert.equal(record?.job.status, "queued")
    assert.equal(record.events[0]?.type, "submitted")
    assert.equal("prompt" in record.job, false)
  }
  assert.equal(await enqueue(peer, submission("jobs", "k", { prompt: "sun" })), null)
  assert.equal(await store.db.xLen(store.names.ready), 3)
  assert.equal(await lookup(store, "unknown"), null)
})
