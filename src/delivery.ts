import { journal } from "./jobs.ts"
import { GROUP, type Store } from "./store.ts"

export interface Delivery {
  id: string
  streamId: string
  worker: string
}

export interface Lease extends Delivery {
  prompt: string
  attempt: number
}

function delivery(entry: { id: string, message: Record<string, string> }, worker: string): Delivery {
  if (!entry.message.job) throw new Error("Expected a job reference in the ready stream")
  return { id: entry.message.job, streamId: entry.id, worker }
}

export async function receive(store: Store, worker: string, count: number) {
  // Do not block this connection. Renewals and completions share the same socket.
  const streams = await store.db.xReadGroup(GROUP, worker, { key: store.names.ready, id: ">" }, { COUNT: count })
  return (streams?.[0]?.messages ?? []).map(entry => delivery(entry, worker))
}

export async function recover(store: Store, worker: string, count: number, idleMs: number, cursor = "0-0") {
  const scan = await store.db.xAutoClaim(store.names.ready, GROUP, worker, idleMs, cursor, { COUNT: count })
  if (scan.deletedMessages?.length) {
    await store.db.hIncrBy(store.names.counts, "missingEntries", scan.deletedMessages.length)
  }
  return {
    cursor: scan.nextId,
    items: scan.messages.flatMap(entry => entry ? [delivery(entry, worker)] : [])
  }
}

// A reclaimed entry can already belong to a different consumer before its
// replacement has written anything to the job hash. Check the PEL itself.
const owner = journal + `
local id, entry, worker = ARGV[2], ARGV[3], ARGV[4]
local pending = redis.call('XPENDING', ready, group, entry, entry, 1)
if #pending ~= 1 or pending[1][2] ~= worker then return 'null' end
local raw = redis.call('HGET', jobs, id)
if not raw then return 'null' end
local job = cjson.decode(raw)
if job.streamId ~= entry then return 'null' end

local function ack()
  redis.call('XACK', ready, group, entry)
  redis.call('XDEL', ready, entry)
end

local function bury(reason)
  job.status, job.error, job.worker = 'dead', reason, nil
  redis.call('ZADD', dead, now, job.id)
  save(job, 'dead', worker)
  ack()
end
`

const start = owner + `
if job.status ~= 'queued' and job.status ~= 'running' then return 'null' end
if job.attempts >= tonumber(ARGV[5]) then
  bury('lease_exhausted')
  return 'null'
end
local event = job.status == 'running' and 'reclaimed' or 'started'
job.status, job.worker = 'running', worker
job.attempts = job.attempts + 1
save(job, event, worker)
return cjson.encode({attempt = job.attempts, prompt = job.prompt})
`

export async function begin(store: Store, item: Delivery, maxAttempts = 3): Promise<Lease | null> {
  const started = await store.run<{ attempt: number, prompt: string } | null>(
    start, item.id, item.streamId, item.worker, String(maxAttempts)
  )
  return started && { ...item, ...started }
}

// Check the attempt too: the same consumer may reclaim its own expired entry.
export const fenced = owner + `
if job.status ~= 'running' or job.worker ~= worker or job.attempts ~= tonumber(ARGV[5]) then
  return 'null'
end
`

export function leaseArgs(lease: Lease) {
  return [lease.id, lease.streamId, lease.worker, String(lease.attempt)]
}

const finish = fenced + `
job.status, job.output = 'succeeded', ARGV[6]
job.worker = nil
save(job, 'succeeded', worker)
ack()
return 'true'
`

export function complete(store: Store, lease: Lease, output: string) {
  return store.run<true | null>(finish, ...leaseArgs(lease), output)
}

// XPENDING and this XCLAIM run inside the same script. A delayed heartbeat
// cannot steal a lease back. JUSTID keeps the stream delivery count unchanged.
const heartbeat = fenced + `
redis.call('XCLAIM', ready, group, worker, 0, entry, 'JUSTID')
return 'true'
`

export function renew(store: Store, lease: Lease) {
  return store.run<true | null>(heartbeat, ...leaseArgs(lease))
}
