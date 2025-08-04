function integer(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number) {
  const raw = env[name] ?? String(fallback)
  const value = Number(raw)
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer from ${min} to ${max}`)
  }
  return value
}

export function settings(env: NodeJS.ProcessEnv = process.env) {
  const namespace = env.QUEUE_NAMESPACE ?? "riq-local"
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(namespace)) throw new Error("Invalid QUEUE_NAMESPACE")
  const redisUrl = env.REDIS_URL ?? "redis://127.0.0.1:6379"
  if (!["redis:", "rediss:"].includes(new URL(redisUrl).protocol)) {
    throw new Error("REDIS_URL requires redis:// or rediss://")
  }
  const base = new URL(env.OPENAI_BASE_URL ?? "http://127.0.0.1:8311/v1")
  if (!["http:", "https:"].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
    throw new Error("Expected an HTTP(S) OPENAI_BASE_URL without credentials or query parameters")
  }
  const model = (env.OPENAI_MODEL ?? "local-chat").trim()
  if (!model) throw new Error("OPENAI_MODEL cannot be blank")
  return {
    namespace, redisUrl, model,
    endpoint: base.href.replace(/\/+$/, "") + "/chat/completions",
    apiKey: env.OPENAI_API_KEY,
    port: integer(env, "PORT", 8312, 1, 65535),
    concurrency: integer(env, "CONCURRENCY", 4, 1, 32),
    visibilityMs: integer(env, "VISIBILITY_MS", 15_000, 300, 600_000),
    timeoutMs: integer(env, "REQUEST_TIMEOUT_MS", 90_000, 100, 1_800_000),
    maxAttempts: integer(env, "MAX_ATTEMPTS", 3, 1, 10),
    retryMs: integer(env, "RETRY_MS", 1000, 50, 60_000)
  }
}

export type Settings = ReturnType<typeof settings>
