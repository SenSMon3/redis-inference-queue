import { randomUUID } from "node:crypto"
import { settings } from "./config.ts"
import { runWorker } from "./runner.ts"
import { connect } from "./store.ts"

const config = settings()
const consumer = randomUUID()
const shutdown = new AbortController()
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => shutdown.abort())
}

const store = await connect(config)
try {
  console.log(`Worker ${consumer} accepting up to ${config.concurrency} jobs`)
  await runWorker(store, config, { signal: shutdown.signal, consumer })
} finally {
  store.close()
}
