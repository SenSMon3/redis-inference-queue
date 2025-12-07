import test from "node:test"
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import { readFile } from "node:fs/promises"
import type { scenario } from "../examples/scenario.ts"

const recording = new URL("../docs/trace.js", import.meta.url)
if (existsSync(recording)) test("the offline replay preserves observed queue depth, timestamps and result counts", async () => {
  const source = await readFile(recording, "utf8")
  const trace = JSON.parse(source.replace(/^window\.QUEUE_TRACE = /, "")) as Awaited<ReturnType<typeof scenario>>
  checkRecording(trace)
})

export function checkRecording(trace: Awaited<ReturnType<typeof scenario>>) {
  assert.equal(trace.exit, 86)
  assert.deepEqual(trace.frames.map(frame => frame.step),
    ["accepted", "crashed", "duplicate", "conflict", "recovered", "split", "retried", "replayed"])
  let last = 0
  for (const frame of trace.frames) {
    assert.ok(frame.elapsedMs >= last)
    last = frame.elapsedMs
    const count = (status: string) => frame.jobs.filter(job => job.status === status).length
    assert.equal(frame.health.queue.pending, count("running"))
    assert.equal(frame.health.queue.delayed, count("retrying"))
    assert.equal(frame.health.queue.dead, count("dead"))
    assert.equal(frame.health.queue.ready, count("queued"))
    assert.equal(frame.health.totals.succeeded, count("succeeded"))
    assert.equal(frame.health.totals.submitted, frame.jobs.length)
  }
  const [lost, busy, invalid] = trace.history
  assert.ok(lost && busy && invalid)
  const event = (record: typeof lost, type: string) => {
    const found = record.events.find(e => e.type === type)
    assert.ok(found)
    return found
  }
  assert.equal(event(lost, "started").streamId, event(lost, "reclaimed").streamId)
  assert.ok(event(busy, "dispatched").at - event(busy, "retrying").at >= trace.retryMs)
  assert.notEqual(event(invalid, "replayed").streamId, event(invalid, "submitted").streamId)
  assert.equal(trace.frames.at(-1)?.calls, 6)
  assert.equal(trace.readback.pending, 0)
  assert.deepEqual(trace.readback.jobs, trace.frames.at(-1)?.jobs.map(({ id, status, output }) => ({ id, status, output })))
}
