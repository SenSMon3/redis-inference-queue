import test from "node:test"
import assert from "node:assert/strict"
import { modelDouble } from "../examples/mock-server.ts"
import { chat } from "../src/chat.ts"
import { settings } from "../src/config.ts"

test("the model double produces a recoverable 429 or a permanent 400 on the first call", async t => {
  const model = await modelDouble()
  t.after(model.close)
  const config = settings({ OPENAI_BASE_URL: model.base })
  await assert.rejects(chat(config, "retry: busy"), { message: "http_429", retryable: true })
  assert.equal(await chat(config, "retry: busy"), "Echo: retry: busy")
  await assert.rejects(chat(config, "dead: rejected"), { message: "http_400", retryable: false })
  assert.equal(await chat(config, "dead: rejected"), "Echo: dead: rejected")
  assert.equal(model.calls.get("retry: busy"), 2)
})
