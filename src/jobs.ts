import { randomUUID } from "node:crypto"
import { context, type Store } from "./store.ts"
import type { Submission } from "./submission.ts"

export interface JobEvent {
  at: number
  type: string
  attempt: number
  streamId: string
  worker?: string
  error?: string
}

export interface Job {
  id: string
  status: "queued" | "running" | "retrying" | "succeeded" | "dead"
  attempts: number
  replays: number
  createdAt: number
  updatedAt: number
  streamId: string
  worker?: string
  output?: string
  error?: string
  dueAt?: number
}

interface RecordInRedis extends Job {
  prompt: string
  events: JobEvent[]
  startedDelivery?: number
}

export const journal = context + `
local function save(job, event, worker)
  if job.status ~= 'running' then job.startedDelivery = nil end
  job.updatedAt = now
  table.insert(job.events, {at = now, type = event, attempt = job.attempts,
    streamId = job.streamId, worker = worker, error = job.error})
  if #job.events > 64 then table.remove(job.events, 1) end
  redis.call('HSET', jobs, job.id, cjson.encode(job))
  redis.call('HINCRBY', counts, event, 1)
end

local function queue(job, event)
  job.streamId = redis.call('XADD', ready, '*', 'job', job.id)
  job.status = 'queued'
  job.worker, job.error, job.dueAt = nil, nil, nil
  save(job, event)
end
`

const submit = journal + `
local key, fingerprint = ARGV[2], ARGV[3]
local existing = redis.call('HGET', requests, key)
if existing then
  local original = cjson.decode(existing)
  if original.fingerprint ~= fingerprint then return 'null' end
  redis.call('HINCRBY', counts, 'duplicates', 1)
  return cjson.encode({ids = original.ids, deduplicated = true})
end

local ids = {}
for _, input in ipairs(cjson.decode(ARGV[4])) do
  table.insert(ids, input.id)
  queue({id = input.id, prompt = input.prompt, createdAt = now,
         attempts = 0, replays = 0, events = {}}, 'submitted')
end
redis.call('HSET', requests, key, cjson.encode({fingerprint = fingerprint, ids = ids}))
return cjson.encode({ids = ids, deduplicated = false})
`

export function enqueue(store: Store, request: Submission) {
  const inputs = request.prompts.map(prompt => ({ id: randomUUID(), prompt }))
  return store.run<{ ids: string[], deduplicated: boolean } | null>(
    submit, request.key, request.fingerprint, JSON.stringify(inputs)
  )
}

export async function lookup(store: Store, id: string) {
  const raw = await store.db.hGet(store.names.jobs, id)
  if (!raw) return null
  const { prompt: _, startedDelivery: _delivery, events, ...job } = JSON.parse(raw) as RecordInRedis
  return { job, events }
}
