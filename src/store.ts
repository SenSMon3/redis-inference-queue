import { createClient } from "@redis/client"
import type { Settings } from "./config.ts"

export const GROUP = "inference"

export function keys(namespace: string) {
  const prefix = `riq:{${namespace}}:`
  return {
    ready: prefix + "ready",
    jobs: prefix + "jobs",
    requests: prefix + "requests",
    delayed: prefix + "delayed",
    dead: prefix + "dead",
    counts: prefix + "counts",
    workers: prefix + "workers"
  }
}

export async function connect(config: Settings) {
  const db = createClient({
    url: config.redisUrl,
    socket: { connectTimeout: 3000, reconnectStrategy: false },
    disableOfflineQueue: true
  })
  db.on("error", () => console.error("Redis connection failed"))
  await db.connect()
  const names = keys(config.namespace)
  try {
    await db.xGroupCreate(names.ready, GROUP, "0", { MKSTREAM: true })
  } catch (error) {
    // Concurrent starts are expected. Authentication or write failures must still surface.
    if (!(error instanceof Error && error.message.startsWith("BUSYGROUP"))) {
      db.destroy()
      throw error
    }
  }

  async function run<T>(script: string, ...args: string[]): Promise<T> {
    const response = await db.eval(script, {
      keys: Object.values(names),
      arguments: [GROUP, ...args]
    })
    if (typeof response !== "string") throw new Error("Expected a JSON script reply")
    return JSON.parse(response) as T
  }

  return { db, names, run, close: () => { if (db.isOpen) db.destroy() } }
}

export type Store = Awaited<ReturnType<typeof connect>>

// Scripts use a fixed list of keys. Keep this order aligned with keys().
export const context = `
local ready, jobs, requests, delayed, dead, counts, workers = unpack(KEYS)
local group = ARGV[1]
local clock = redis.call('TIME')
local now = tonumber(clock[1]) * 1000 + math.floor(tonumber(clock[2]) / 1000)
`
