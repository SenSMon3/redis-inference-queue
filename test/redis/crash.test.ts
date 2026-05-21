import assert from "node:assert/strict"
import test from "node:test"
import { launch } from "../../examples/children.ts"
import { modelDouble } from "../../examples/mock-server.ts"
import { begin, complete, recover } from "../../src/delivery.ts"
import { health } from "../../src/health.ts"
import { enqueue, lookup } from "../../src/jobs.ts"
import { submission } from "../../src/submission.ts"
import { lab } from "./fixture.ts"

test("a process exits after HTTP success but before persistence, leaving one recoverable entry", async t => {
  const upstream = await modelDouble()
  t.after(upstream.close)
  const { config, store } = await lab(t, { endpoint: upstream.base + "/chat/completions" })
  const receipt = await enqueue(store, submission("jobs", "key", { prompt: "lost answer" }))
  assert.ok(receipt?.ids[0])
  const worker = launch(config, "worker-a")
  assert.equal(await worker.exited, 86)
  const record = await lookup(store, receipt.ids[0])
  assert.equal(record?.job.status, "running")
  assert.equal(record.job.output, undefined)
  assert.equal(upstream.calls.get("lost answer"), 1)
  assert.equal((await health(store)).queue.pending, 1)
  const [orphan] = (await recover(store, "worker-b", 1, 0)).items
  assert.ok(orphan)
  const next = await begin(store, orphan)
  assert.equal(next?.attempt, 2)
  assert.ok(await complete(store, next, "recovered"))
  assert.equal((await health(store)).queue.pending, 0)
})
