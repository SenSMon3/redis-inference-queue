import test from "node:test"
import assert from "node:assert/strict"
import { once } from "node:events"
import { createServer } from "node:http"
import { chat, ChatError } from "../src/chat.ts"
import { settings } from "../src/config.ts"
import { readJson } from "../src/body.ts"

test("the local server receives the exact non-streaming chat request", async t => {
  const server = createServer(async (req, res) => {
    assert.equal(req.url, "/v1/chat/completions")
    assert.equal(req.method, "POST")
    assert.equal(req.headers.authorization, "Bearer test-token")
    assert.deepEqual(await readJson(req, 4096), {
      model: "local-chat", stream: false, messages: [{ role: "user", content: "hello" }]
    })
    res.end(JSON.stringify({ choices: [{ message: { content: "世界" } }] }))
  }).listen(0, "127.0.0.1")
  await once(server, "listening")
  t.after(() => { server.close() })
  const address = server.address()
  assert.ok(address && typeof address !== "string")
  const config = settings({
    OPENAI_BASE_URL: `http://127.0.0.1:${address.port}/v1`,
    OPENAI_API_KEY: "test-token"
  })
  assert.equal(await chat(config, "hello"), "世界")
})

test("transport status drives retries and upstream error text stays private", async t => {
  for (const [status, retryable] of [[400, false], [401, false], [408, true], [429, true], [503, true]] as const) {
    const mock = t.mock.method(globalThis, "fetch", async () => new Response("private", { status }))
    await assert.rejects(chat(settings({}), "hi"), e =>
      e instanceof ChatError && e.retryable === retryable && e.message === "http_" + status)
    mock.mock.restore()
  }
})

test("malformed responses and oversized completions cannot become results", async t => {
  for (const [body, code] of [
    ["", "invalid_json"], ["{}", "invalid_completion"], ["X".repeat(1_048_577), "response_too_large"],
    [new Uint8Array([0x7b, 0xc3, 0x28, 0x7d]), "invalid_json"],
    [JSON.stringify({ choices: { 0: { message: { content: "bad" } } } }), "invalid_completion"],
    [JSON.stringify({ error: {}, choices: [{ message: { content: "bad" } }] }), "invalid_completion"],
    [JSON.stringify({ choices: [null] }), "invalid_completion"],
    [JSON.stringify({ choices: [{ message: { content: false } }] }), "invalid_completion"]
  ] as const) {
    const mock = t.mock.method(globalThis, "fetch", async () => new Response(body))
    await assert.rejects(chat(settings({}), "hi"), e =>
      e instanceof ChatError && !e.retryable && e.message === code)
    mock.mock.restore()
  }
})

test("a transport failure while reading the body still permits a retry", async t => {
  const broken = new ReadableStream({
    start(controller) { controller.error(new TypeError("connection dropped")) }
  })
  t.mock.method(globalThis, "fetch", async () => new Response(broken))
  await assert.rejects(chat(settings({}), "hi"), { message: "incomplete_body", retryable: true })
})

test("the timeout covers response bodies, and redirects cannot change the configured target", async t => {
  let followed = false
  const server = createServer((req, res) => {
    if (req.url === "/slow/chat/completions") {
      res.writeHead(200)
      res.write('{"choices":')
    } else if (req.url === "/redirect/chat/completions") {
      res.writeHead(307, { Location: "/other" }).end()
    } else {
      followed = true
      res.end()
    }
  }).listen(0, "127.0.0.1")
  await once(server, "listening")
  t.after(() => { server.close(); server.closeAllConnections() })
  const address = server.address()
  assert.ok(address && typeof address !== "string")
  const root = "http://127.0.0.1:" + address.port
  const slow = settings({ OPENAI_BASE_URL: root + "/slow", REQUEST_TIMEOUT_MS: "150" })
  await assert.rejects(chat(slow, "hi"), { message: "timeout", retryable: true })
  const redirect = settings({ OPENAI_BASE_URL: root + "/redirect" })
  await assert.rejects(chat(redirect, "hi"), { message: "http_307", retryable: false })
  assert.equal(followed, false)
})
