import { journal } from "./jobs.ts"
import { context, GROUP, type Store } from "./store.ts"

export interface Delivery {
  id: string
  streamId: string
  worker: string
  // Redis counts deliveries even when a process dies before starting its model call.
  deliveryCount: number
}

export interface Lease extends Delivery {
  prompt: string
  attempt: number
}

function delivery(entry: { id: string, message: Record<string, string> }, worker: string): Delivery {
  if (!entry.message.job) throw new Error("Expected a job reference in the ready stream")
  // XREADGROUP with '>' only returns previously undelivered entries.
  return { id: entry.message.job, streamId: entry.id, worker, deliveryCount: 1 }
}

export async function receive(store: Store, worker: string, count: number) {
  // Do not block this connection. Renewals and completions share the same socket.
  const streams = await store.db.xReadGroup(GROUP, worker, { key: store.names.ready, id: ">" }, { COUNT: count })
  return (streams?.[0]?.messages ?? []).map(entry => delivery(entry, worker))
}

// Read the PEL count in the same script as XAUTOCLAIM. A second claim under
// the same consumer name could otherwise change the count before we read it.
const claim = context + `
local worker, idle, cursor, count = unpack(ARGV, 2)
local page = redis.call('XAUTOCLAIM', ready, group, worker, idle, cursor, 'COUNT', count)
local result = {page[1]}
for _, entry in ipairs(page[2]) do
  local streamId, fields = entry[1], entry[2]
  local id
  for i = 1, #fields, 2 do
    if fields[i] == 'job' then id = fields[i + 1] end
  end
  if not id then return redis.error_reply('Expected a job reference in the ready stream') end
  local pending = redis.call('XPENDING', ready, group, streamId, streamId, 1)
  table.insert(result, {id = id, streamId = streamId, worker = worker, deliveryCount = pending[1][4]})
end
if page[3] and #page[3] > 0 then
  redis.call('HINCRBY', counts, 'missingEntries', #page[3])
end
return cjson.encode(result)
`

export async function recover(store: Store, worker: string, count: number, idleMs: number, cursor = "0-0") {
  const [next, ...items] = await store.run<[string, ...Delivery[]]>(
    claim, worker, String(idleMs), cursor, String(count)
  )
  return { cursor: next, items }
}

// A reclaimed entry can already belong to a different consumer before its
// replacement has written anything to the job hash. Check the PEL itself.
const owner = journal + `
local id, entry, worker, delivery = ARGV[2], ARGV[3], ARGV[4], tonumber(ARGV[5])
local pending = redis.call('XPENDING', ready, group, entry, entry, 1)
if #pending ~= 1 or pending[1][2] ~= worker or pending[1][4] ~= delivery then return 'null' end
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
-- A duplicate begin must not consume another attempt or bury a live last attempt.
if job.status == 'running' and job.startedDelivery == delivery then return 'null' end
if job.attempts >= tonumber(ARGV[6]) then
  bury('lease_exhausted')
  return 'null'
end
local event = job.status == 'running' and 'reclaimed' or 'started'
job.status, job.worker, job.startedDelivery = 'running', worker, delivery
job.attempts = job.attempts + 1
save(job, event, worker)
return cjson.encode({attempt = job.attempts, prompt = job.prompt})
`

function deliveryArgs(item: Delivery) {
  return [item.id, item.streamId, item.worker, String(item.deliveryCount)]
}

export async function begin(store: Store, item: Delivery, maxAttempts = 3): Promise<Lease | null> {
  const started = await store.run<{ attempt: number, prompt: string } | null>(
    start, ...deliveryArgs(item), String(maxAttempts)
  )
  return started && { ...item, ...started }
}

// A claim alone does not authorize settlement until begin records the delivery.
export const fenced = owner + `
if job.status ~= 'running' or job.worker ~= worker or job.startedDelivery ~= delivery
    or job.attempts ~= tonumber(ARGV[6]) then
  return 'null'
end
`

export function leaseArgs(lease: Lease) {
  return [...deliveryArgs(lease), String(lease.attempt)]
}

const finish = fenced + `
job.status, job.output = 'succeeded', ARGV[7]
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
