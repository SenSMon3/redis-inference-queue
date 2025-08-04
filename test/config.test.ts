import assert from "node:assert/strict"
import test from "node:test"
import { settings } from "../src/config.ts"

test("defaults target the local chat server and API", () => {
  const config = settings({})
  assert.equal(config.port, 8312)
  assert.equal(config.model, "local-chat")
  assert.equal(config.endpoint, "http://127.0.0.1:8311/v1/chat/completions")
  assert.equal(settings({ OPENAI_BASE_URL: "http://localhost:9001/chat/" }).endpoint,
    "http://localhost:9001/chat/chat/completions")
})

test("bad namespaces, URL forms and unbounded settings fail before connecting", () => {
  for (const env of [
    { QUEUE_NAMESPACE: "a}{b" }, { OPENAI_BASE_URL: "file:///etc/hosts" },
    { OPENAI_BASE_URL: "https://example.org/?x=1" }, { REDIS_URL: "http://localhost" },
    { CONCURRENCY: "2.5" }, { PORT: "0" }, { VISIBILITY_MS: "20" },
    { MAX_ATTEMPTS: "0" }, { REQUEST_TIMEOUT_MS: "NaN" }, { RETRY_MS: "10000000" }
  ]) assert.throws(() => settings(env))
})
