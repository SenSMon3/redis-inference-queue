import { context, type Store } from "./store.ts"

export interface Health {
  status: "ok"
  queue: { ready: number, pending: number, delayed: number, dead: number, workers: number }
  totals: Record<string, number>
}

const inspect = context + `
local pending = redis.call('XPENDING', ready, group)[1]
local queued = redis.call('XLEN', ready) - pending
local totals = {}
for _, name in ipairs({'submitted', 'started', 'reclaimed', 'retrying', 'dispatched',
                      'succeeded', 'dead', 'replayed', 'duplicates', 'missingEntries'}) do
  totals[name] = tonumber(redis.call('HGET', counts, name) or '0')
end
redis.call('ZREMRANGEBYSCORE', workers, '-inf', now - 10000)
return cjson.encode({status = 'ok', totals = totals, queue = {
  ready = math.max(queued, 0), pending = pending,
  delayed = redis.call('ZCARD', delayed), dead = redis.call('ZCARD', dead),
  workers = redis.call('ZCARD', workers)
}})
`

export function health(store: Store) {
  return store.run<Health>(inspect)
}

const pulse = context + `
redis.call('ZADD', workers, now, ARGV[2])
return 'true'
`

export function announce(store: Store, worker: string) {
  return store.run<true>(pulse, worker)
}

const depart = context + `
redis.call('ZREM', workers, ARGV[2])
-- Deleting a consumer with pending work would make those entries unclaimable.
if #redis.call('XPENDING', ready, group, '-', '+', 1, ARGV[2]) == 0 then
  redis.call('XGROUP', 'DELCONSUMER', ready, group, ARGV[2])
end
return 'true'
`

export function withdraw(store: Store, worker: string) {
  return store.run<true>(depart, worker)
}
