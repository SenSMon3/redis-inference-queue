import type { Settings } from "./config.ts"
import { fenced, leaseArgs, type Lease } from "./delivery.ts"
import { journal } from "./jobs.ts"
import type { Store } from "./store.ts"
import type { ChatError } from "./chat.ts"

const settle = fenced + `
local code, delay = ARGV[7], tonumber(ARGV[8])
if delay == 0 then
  bury(code)
else
  job.status, job.error, job.worker = 'retrying', code, nil
  job.dueAt = now + delay
  redis.call('ZADD', delayed, job.dueAt, job.id)
  save(job, 'retrying', worker)
  ack()
end
return 'true'
`

export function fail(store: Store, lease: Lease, error: ChatError, config: Settings) {
  const retry = error.retryable && lease.attempt < config.maxAttempts
  const delay = retry ? Math.min(60_000, config.retryMs * 2 ** (lease.attempt - 1)) : 0
  return store.run<true | null>(settle, ...leaseArgs(lease), error.message, String(delay))
}

// A single Redis clock determines readiness even when workers have different clocks.
const dispatch = journal + `
local ids = redis.call('ZRANGEBYSCORE', delayed, '-inf', now, 'LIMIT', 0, tonumber(ARGV[2]))
for _, id in ipairs(ids) do
  local job = cjson.decode(redis.call('HGET', jobs, id))
  if job.status == 'retrying' then queue(job, 'dispatched') end
  redis.call('ZREM', delayed, id)
end
return cjson.encode(#ids)
`

export function promote(store: Store, limit: number) {
  return store.run<number>(dispatch, String(limit))
}

const retryDead = journal + `
local id = ARGV[2]
local raw = redis.call('HGET', jobs, id)
if not raw then return 'null' end
local job = cjson.decode(raw)
if job.status ~= 'dead' then return 'false' end
job.replays, job.attempts = job.replays + 1, 0
queue(job, 'replayed')
redis.call('ZREM', dead, id)
return 'true'
`

export function replay(store: Store, id: string) {
  return store.run<boolean | null>(retryDead, id)
}

export function deadLetters(store: Store) {
  return store.db.zRange(store.names.dead, 0, 49, { REV: true })
}
