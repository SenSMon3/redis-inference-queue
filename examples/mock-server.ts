import { once } from "node:events"
import { createServer } from "node:http"
import { setTimeout as sleep } from "node:timers/promises"
import { readJson } from "../src/body.ts"

interface Payload {
  model: string
  stream: boolean
  messages: { role: string, content: string }[]
}

// A deterministic protocol double, deliberately independent of Redis.
export async function modelDouble(port = 0, latency = 0) {
  const calls = new Map<string, number>()
  let active = 0
  let peak = 0
  const server = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/v1/chat/completions") {
      res.writeHead(404).end()
      return
    }
    active++
    peak = Math.max(peak, active)
    try {
      const body = await readJson(req, 65_536) as Payload
      const prompt = body.messages?.[0]?.content
      if (typeof prompt !== "string" || body.messages[0]?.role !== "user" ||
          !body.model || body.stream !== false) {
        res.writeHead(400).end()
        return
      }
      const n = 1 + (calls.get(prompt) ?? 0)
      calls.set(prompt, n)
      if (latency) await sleep(latency)
      if (n === 1 && prompt.startsWith("retry:")) return void res.writeHead(429).end()
      if (n === 1 && prompt.startsWith("dead:")) return void res.writeHead(400).end()
      res.setHeader("Content-Type", "application/json")
      res.end(JSON.stringify({
        model: body.model, choices: [{ index: 0, message: { role: "assistant", content: "Echo: " + prompt } }]
      }))
    } catch {
      res.writeHead(400).end()
    } finally {
      active--
    }
  })
  server.listen(port, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  if (!address || typeof address === "string") throw new Error("Mock server failed to bind")
  return {
    base: `http://127.0.0.1:${address.port}/v1`,
    calls,
    peak: () => peak,
    close: () => { server.close(); server.closeAllConnections() }
  }
}
