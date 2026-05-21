import { settings } from "../src/config.ts"
import { runWorker } from "../src/runner.ts"
import { connect } from "../src/store.ts"

// Only the experiment forks this entry point. The normal worker has no crash flag.
const consumer = process.argv[2]
if (!process.send || (consumer !== "worker-a" && consumer !== "worker-b")) {
  throw new Error("Run npm run experiment to start isolated workers")
}
const stop = new AbortController()
process.once("message", () => stop.abort())
process.once("disconnect", () => stop.abort())
const config = settings()
const store = await connect(config)
try {
  await runWorker(store, config, {
    consumer, signal: stop.signal,
    afterChat: consumer === "worker-a" ? () => process.exit(86) : undefined
  })
} finally {
  store.close()
  if (process.connected) process.disconnect()
}
