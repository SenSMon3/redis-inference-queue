import { checkRecording } from "../trace.test.ts"
import test from "node:test"
import assert from "node:assert/strict"
import { scenario } from "../../examples/scenario.ts"

test("the recorded HTTP experiment recovers a crash, retries a 429 and replays a dead letter", async () => {
  const report = await scenario()
  checkRecording(report)
  assert.equal(report.frames.length, 8)
  assert.deepEqual(report.history.map(record => record.events.map(event => event.type)), [
    ["submitted", "started", "reclaimed", "succeeded"],
    ["submitted", "started", "retrying", "dispatched", "started", "succeeded"],
    ["submitted", "started", "dead", "replayed", "started", "succeeded"]
  ])
  assert.equal(report.frames.at(-1)?.health.totals.duplicates, 1)
})
