import { randomBytes } from "node:crypto"
import type { TestContext } from "node:test"
import { settings, type Settings } from "../../src/config.ts"
import { connect } from "../../src/store.ts"

export async function lab(t: TestContext, overrides: Partial<Settings> = {}) {
  if (!process.env.REDIS_URL) throw new Error("Set REDIS_URL to a disposable Redis 7+ instance")
  const base = settings({ REDIS_URL: process.env.REDIS_URL, QUEUE_NAMESPACE: process.env.QUEUE_NAMESPACE })
  const config = {
    ...base, ...overrides,
    namespace: base.namespace.slice(0, 46) + "-test-" + randomBytes(6).toString("hex")
  }
  const store = await connect(config)
  t.after(async () => {
    try { await store.db.unlink(Object.values(store.names)) }
    finally { store.close() }
  })
  return { config, store }
}
