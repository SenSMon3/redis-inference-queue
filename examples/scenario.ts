import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { once } from "node:events"
import { setTimeout as sleep } from "node:timers/promises"
import { settings } from "../src/config.ts"
import type { Health } from "../src/health.ts"
import { api } from "../src/http.ts"
import type { Job, JobEvent } from "../src/jobs.ts"
import { connect } from "../src/store.ts"
import { launch, readAfterExit } from "./children.ts"
import { modelDouble } from "./mock-server.ts"

interface Snapshot {
  step: string
  elapsedMs: number
  http: number
  health: Health
  calls: number
  jobs: Job[]
}

export async function scenario() {
  if (!process.env.REDIS_URL) throw new Error("Point REDIS_URL at a disposable Redis 7+ process")
  const base = settings({ REDIS_URL: process.env.REDIS_URL, QUEUE_NAMESPACE: process.env.QUEUE_NAMESPACE })
  const namespace = base.namespace.slice(0, 46) + "-demo-" + randomBytes(6).toString("hex")
  const store = await connect({ ...base, namespace })
  const model = await modelDouble(0, 125)
  const config = {
    ...base, namespace, endpoint: model.base + "/chat/completions", visibilityMs: 1200, retryMs: 900
  }
  const server = api(store)
  let peer: ReturnType<typeof launch> | undefined
  try {
    server.listen(0, "127.0.0.1")
    await once(server, "listening")
    const address = server.address()
    assert.ok(address && typeof address !== "string")
    const host = "http://127.0.0.1:" + address.port
    const redis = (await store.db.info("server")).match(/redis_version:([^\r\n]+)/)?.[1]
    assert.ok(redis)
    const start = performance.now()
    const ids: string[] = []
    const frames: Snapshot[] = []
    const post = (path: string, key: string, data?: unknown) => fetch(host + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify(data)
    })
    async function get<T>(path: string) {
      const res = await fetch(host + path)
      assert.equal(res.status, 200)
      return await res.json() as T
    }
    const read = (id: string) => get<Job>("/jobs/" + id)
    async function waitFor(id: string, status: Job["status"]) {
      const deadline = Date.now() + 10_000
      do {
        const job = await read(id)
        if (job.status === status) return job
        await sleep(20)
      } while (Date.now() < deadline)
      throw new Error("Timed out waiting for " + status)
    }
    async function snapshot(step: string, http: number) {
      const jobs = await Promise.all(ids.map(read))
      const health = await get<Health>("/health")
      const calls = [...model.calls.values()].reduce((a, b) => a + b, 0)
      const frame = { step, elapsedMs: Math.round(performance.now() - start), http, health, calls, jobs }
      frames.push(frame)
      return frame
    }

    const input = { prompt: "Summarize the outage." }
    const submit = await post("/jobs", "report", input)
    assert.equal(submit.status, 202)
    const { id } = await submit.json() as { id: string }
    ids.push(id)
    await snapshot("accepted", submit.status)

    const first = launch(config, "worker-a")
    const exit = await first.exited
    assert.equal(exit, 86)
    const lost = await snapshot("crashed", 200)
    assert.equal(lost.health.queue.pending, 1)
    assert.equal(lost.jobs[0]?.status, "running")
    assert.equal(lost.jobs[0]?.output, undefined)
    assert.equal(lost.calls, 1)

    const duplicate = await post("/jobs", "report", input)
    assert.equal(duplicate.status, 200)
    assert.deepEqual(await duplicate.json(), { id, deduplicated: true })
    await snapshot("duplicate", duplicate.status)
    const conflict = await post("/jobs", "report", { prompt: "Different payload" })
    assert.equal(conflict.status, 409)
    assert.deepEqual(await conflict.json(), { error: "idempotency_key_conflict" })
    await snapshot("conflict", conflict.status)

    peer = launch(config, "worker-b")
    const recovered = await waitFor(id, "succeeded")
    assert.equal(recovered.attempts, 2)
    assert.equal(recovered.output, "Echo: " + input.prompt)
    const settled = await snapshot("recovered", 200)
    assert.equal(settled.health.queue.pending, 0)
    assert.equal(settled.health.totals.reclaimed, 1)
    assert.equal(settled.calls, 2)

    const batch = await post("/batches", "review", { prompts: ["retry: busy", "dead: bad input"] })
    assert.equal(batch.status, 202)
    const { ids: pair } = await batch.json() as { ids: [string, string] }
    ids.push(...pair)
    await Promise.all([waitFor(pair[0], "retrying"), waitFor(pair[1], "dead")])
    const split = await snapshot("split", batch.status)
    assert.equal(split.health.queue.delayed, 1)
    assert.equal(split.health.queue.dead, 1)
    await waitFor(pair[0], "succeeded")
    await snapshot("retried", 200)
    assert.deepEqual(await get("/dead"), { ids: [pair[1]] })
    const replay = await post("/jobs/" + pair[1] + "/replay", "review-replay")
    assert.equal(replay.status, 202)
    await replay.json()
    const restored = await waitFor(pair[1], "succeeded")
    assert.equal(restored.replays, 1)
    const last = await snapshot("replayed", replay.status)
    assert.equal(last.health.totals.succeeded, 3)
    assert.equal(last.health.queue.dead, 0)
    assert.equal(last.health.queue.pending, 0)
    assert.equal(last.calls, 6)
    const history = await Promise.all(ids.map(async jobId => {
      const { events } = await get<{ events: JobEvent[] }>("/jobs/" + jobId + "/events")
      return { id: jobId, events }
    }))
    assert.equal(await peer.stop(), 0)
    peer = undefined
    const readback = await readAfterExit(config, ids)
    assert.equal(readback.pending, 0)
    assert.deepEqual(readback.jobs, last.jobs.map(({ id, status, output }) => ({ id, status, output })))
    return { redis, exit, visibilityMs: config.visibilityMs, retryMs: config.retryMs, frames, history, readback }
  } finally {
    try {
      if (peer) assert.equal(await peer.stop(), 0)
    } finally {
      server.close()
      model.close()
      try { await store.db.unlink(Object.values(store.names)) }
      finally { store.close() }
    }
  }
}
