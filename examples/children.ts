import { fork } from "node:child_process"
import type { Settings } from "../src/config.ts"

export function launch(config: Settings, consumer: "worker-a" | "worker-b") {
  const options: import("node:child_process").ForkOptions & { windowsHide: boolean } = {
    windowsHide: true,
    execArgv: [],
    env: {
      SystemRoot: process.env.SystemRoot,
      REDIS_URL: config.redisUrl,
      QUEUE_NAMESPACE: config.namespace,
      OPENAI_BASE_URL: config.endpoint.replace(/\/chat\/completions$/, ""),
      OPENAI_MODEL: config.model,
      RETRY_MS: String(config.retryMs),
      VISIBILITY_MS: String(config.visibilityMs)
    }
  }
  const child = fork(new URL("./lab-worker.ts", import.meta.url), [consumer], options)
  const exited = new Promise<number | null>((resolve, reject) => {
    child.once("exit", resolve)
    child.once("error", reject)
  })
  // Guard against orphaned workers if an assertion fails or a dependency stalls.
  const deadline = setTimeout(() => child.kill(), 30_000)
  child.once("close", () => clearTimeout(deadline))
  return {
    exited,
    stop: async () => {
      if (child.connected) child.send("drain")
      return exited
    }
  }
}
