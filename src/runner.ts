import { randomUUID } from "node:crypto"
import { setTimeout as sleep } from "node:timers/promises"
import { chat, ChatError } from "./chat.ts"
import type { Settings } from "./config.ts"
import { announce, withdraw } from "./health.ts"
import { begin, complete, receive, recover, renew, type Delivery, type Lease } from "./delivery.ts"
import { fail, promote } from "./retry.ts"
import type { Store } from "./store.ts"

export interface WorkerOptions {
  signal: AbortSignal
  consumer?: string
  // The crash experiment exits here, outside the model call and before Redis commit.
  afterChat?: (lease: Lease) => void
}

async function processOne(store: Store, config: Settings, item: Delivery, options: WorkerOptions) {
  const lease = await begin(store, item, config.maxAttempts)
  if (!lease) return

  // Shutdown drains owned calls. Losing this particular lease must instead
  // interrupt the request, including an in-progress response body.
  const done = new AbortController()
  const heartbeat = async () => {
    while (!done.signal.aborted) {
      await sleep(Math.floor(config.visibilityMs / 3), undefined, { signal: done.signal }).catch(() => {})
      if (done.signal.aborted) return
      if (!(await renew(store, lease))) done.abort()
    }
  }
  const renewal = heartbeat().catch(error => {
    done.abort()
    return { error }
  })
  try {
    let output
    try {
      output = await chat(config, lease.prompt, done.signal)
    } catch (error) {
      if (done.signal.aborted) return
      if (!(error instanceof ChatError)) throw error
      await fail(store, lease, error, config)
      return
    }
    if (done.signal.aborted) return
    options.afterChat?.(lease)
    await complete(store, lease, output)
  } finally {
    done.abort()
    const failure = await renewal
    if (failure) throw failure.error
  }
}

export async function runWorker(store: Store, config: Settings, options: WorkerOptions) {
  const worker = options.consumer ?? randomUUID()
  let cursor = "0-0"
  let failure: unknown
  const stopping = () => options.signal.aborted || Boolean(failure)
  const active = new Set<Promise<void>>()
  const poll = Math.min(150, Math.floor(config.visibilityMs / 5))
  await announce(store, worker)
  const pulse = setInterval(() => {
    announce(store, worker).catch(error => { failure = error })
  }, 2500)
  try {
    while (!stopping()) {
      const free = config.concurrency - active.size
      if (!free) {
        await Promise.race(active)
        continue
      }
      await promote(store, free)
      if (stopping()) break
      const scan = await recover(store, worker, free, config.visibilityMs, cursor)
      cursor = scan.cursor
      const batch = scan.items
      const room = free - batch.length
      // Drain claims already made by Redis, but do not acquire more work after shutdown.
      if (room > 0 && !stopping()) batch.push(...await receive(store, worker, room))
      for (const item of batch) {
        const task = processOne(store, config, item, options)
          .catch(error => { failure = error })
          .finally(() => active.delete(task))
        active.add(task)
      }
      if (!batch.length && !stopping()) await sleep(poll)
    }
  } finally {
    await Promise.all(active)
    clearInterval(pulse)
    if (store.db.isReady) await withdraw(store, worker)
  }
  if (failure) throw failure
}
