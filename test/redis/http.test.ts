import test from "node:test"
import assert from "node:assert/strict"
import { once } from "node:events"
import { api } from "../../src/http.ts"
import { lab } from "./fixture.ts"

test("HTTP accepts submissions, returns a pollable Location and protects job internals", async t => {
  const { store } = await lab(t)
  const server = api(store).listen(0, "127.0.0.1")
  await once(server, "listening")
  t.after(() => { server.close() })
  const addr = server.address()
  assert.ok(addr && typeof addr !== "string")
  const base = "http://127.0.0.1:" + addr.port
  const post = (body: string, headers = {}, route = "/jobs") => fetch(base + route, {
    method: "POST", body,
    headers: { "Idempotency-Key": "one", "Content-Type": "application/json", ...headers }
  })

  const body = JSON.stringify({ prompt: "keep this private" })
  const first = await post(body)
  assert.equal(first.status, 202)
  const receipt = await first.json() as { id: string, deduplicated: boolean }
  assert.equal(first.headers.get("location"), "/jobs/" + receipt.id)
  const again = await post(body)
  assert.equal(again.status, 200)
  assert.deepEqual(await again.json(), { id: receipt.id, deduplicated: true })
  assert.equal((await post('{"prompt":"different"}')).status, 409)
  const url = base + first.headers.get("location")
  const state = await (await fetch(url)).json() as Record<string, string>
  assert.equal(state.status, "queued")
  assert.equal(state.prompt, undefined)
  assert.equal(state.events, undefined)
  assert.doesNotMatch(await (await fetch(url + "/events")).text(), /keep this private/)

  const batch = await post('{"prompts":["a","b"]}', { "Idempotency-Key": "two" }, "/batches")
  assert.equal(batch.status, 202)
  assert.equal(((await batch.json()) as { ids: string[] }).ids.length, 2)
  assert.equal((await fetch(base + "/health")).status, 200)
  assert.equal((await fetch(base + "/unknown")).status, 404)
  assert.equal((await post("{")).status, 400)
  assert.equal((await post(body, { "Content-Type": "text/plain" })).status, 415)
  assert.equal((await post(body, { Origin: "https://example.org" })).status, 403)
  assert.equal((await post("x".repeat(524_289))).status, 413)
  assert.equal((await post('{"prompt":"x","base_url":"http://elsewhere/"}')).status, 400)
  assert.equal(await store.db.xLen(store.names.ready), 3)
})
