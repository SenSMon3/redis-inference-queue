import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import { BodyLimit, readJson } from "./body.ts"
import { enqueue, lookup } from "./jobs.ts"
import { health } from "./health.ts"
import { deadLetters, replay } from "./retry.ts"
import { InvalidSubmission, submission } from "./submission.ts"
import type { Store } from "./store.ts"

function send(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" })
  res.end(JSON.stringify(value))
}

async function route(store: Store, req: IncomingMessage, res: ServerResponse) {
  if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(req.headers.host ?? "") || req.headers.origin) {
    return send(res, 403, { error: "loopback_clients_only" })
  }
  const path = req.url ?? ""
  if (req.method === "GET" && path === "/health") {
    return send(res, 200, await health(store))
  }
  if (req.method === "POST" && (path === "/jobs" || path === "/batches")) {
    if (req.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
      return send(res, 415, { error: "expected_application_json" })
    }
    let body
    try {
      body = await readJson(req.iterator({ destroyOnReturn: false }), 524_288)
    } catch (error) {
      req.resume()
      if (error instanceof BodyLimit) return send(res, 413, { error: "body_too_large" })
      return send(res, 400, { error: "invalid_json" })
    }
    const key = req.headers["idempotency-key"]
    const input = submission(path === "/jobs" ? "jobs" : "batches", typeof key === "string" ? key : undefined, body)
    const result = await enqueue(store, input)
    if (!result) return send(res, 409, { error: "idempotency_key_conflict" })
    const status = result.deduplicated ? 200 : 202
    if (path === "/batches") return send(res, status, result)
    res.setHeader("Location", "/jobs/" + result.ids[0])
    return send(res, status, { id: result.ids[0], deduplicated: result.deduplicated })
  }
  if (req.method === "GET" && path === "/dead") {
    return send(res, 200, { ids: await deadLetters(store) })
  }
  const match = /^\/jobs\/([0-9a-f-]{36})(\/events|\/replay)?$/.exec(path)
  if (match?.[1] && match[2] === "/replay" && req.method === "POST") {
    const accepted = await replay(store, match[1])
    if (accepted === null) return send(res, 404, { error: "unknown_job" })
    if (!accepted) return send(res, 409, { error: "job_is_not_dead" })
    return send(res, 202, { id: match[1], status: "queued" })
  }
  if (match?.[1] && req.method === "GET" && match[2] !== "/replay") {
    const record = await lookup(store, match[1])
    if (!record) return send(res, 404, { error: "unknown_job" })
    return send(res, 200, match[2] ? { events: record.events } : record.job)
  }
  return send(res, 404, { error: "unknown_route" })
}

export function api(store: Store) {
  return createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, (req, res) => {
    route(store, req, res).catch(error => {
      if (error instanceof InvalidSubmission) return send(res, 400, { error: error.message })
      console.error("Queue operation failed")
      send(res, 503, { error: "queue_unavailable" })
    })
  })
}
