import { createClient } from "@redis/client"
import { settings } from "../src/config.ts"
import { GROUP, keys } from "../src/store.ts"
import type { Job } from "../src/jobs.ts"

if (!process.env.REDIS_URL || !process.env.QUEUE_NAMESPACE || process.argv.length !== 5) {
  throw new Error("Use npm run experiment to verify the three stored job IDs")
}
const config = settings()
const names = keys(config.namespace)
const db = createClient({ url: config.redisUrl, socket: { reconnectStrategy: false } })
await db.connect()
try {
  // Read only. This process never ran a worker, an API or the mock model.
  const raw = await db.hmGet(names.jobs, process.argv.slice(2))
  const jobs = raw.map(value => {
    if (!value) throw new Error("Missing job after worker exit")
    const { id, status, output } = JSON.parse(value) as Job
    return { id, status, output }
  })
  const { pending } = await db.xPending(names.ready, GROUP)
  console.log(JSON.stringify({ jobs, pending }))
} finally {
  db.destroy()
}
