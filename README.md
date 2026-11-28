# Redis inference queue

A TypeScript job API backed by Redis Streams. Submit a prompt to `POST /jobs`, keep the job ID and disconnect. A worker calls an OpenAI-compatible chat endpoint.

[Record a handoff](docs/index.html) · [Experiment source](examples/experiment.ts) · [简体中文](README.zh-CN.md)

## One job, two model calls, one saved answer

1. Worker A gets HTTP 200 from the model and exits before saving the result. Redis still has a pending entry.
2. The client repeats the submission with the same key and body. It gets the original job ID. Reusing the key with a different prompt returns HTTP 409.
3. Worker B [claims the same entry](src/delivery.ts), calls the model again and saves the answer. Only the current lease holder can commit.

The experiment uses local Redis and a mock model. An idempotency key prevents a duplicate job. A provider could still bill for both calls.

## Reproduce the failure

Use Node.js 22.18+ or 24, npm and a disposable Redis 7+ instance. If you have Docker, you can start one with
`docker run --rm -p 127.0.0.1:6379:6379 redis:7.2-alpine`. In another terminal run

```sh
npm ci
export REDIS_URL=redis://127.0.0.1:6379/0
npm run experiment -- --write
```

In PowerShell set `$env:REDIS_URL = 'redis://127.0.0.1:6379/0'` in place of the export.
The experiment creates a random namespace, starts a loopback API and a deterministic mock
chat server, and launches two worker processes in sequence. It checks the result of each
operation and removes only its own Redis keys. Open `docs/replay.html` to step through your run.
The raw data is in `docs/trace.js`.

| Experiment step | Expected result |
| --- | --- |
| Worker A exits with code 86 after HTTP success | One entry pending. No stored answer. |
| Same key with the same prompt, then with a different prompt | HTTP 200 with the same ID, then HTTP 409. |
| Worker B takes over the same stream ID | Two model calls for the first job, one saved output. |
| Two more jobs receive HTTP 429 and 400 | One scheduled retry, one dead letter. |
| Automatic retry and manual replay finish | Six mock calls across three jobs. All three succeeded. |
| A separate reader opens Redis after both workers exit | All three outputs match. Zero pending entries. |

The mock echoes its input. The experiment
does not measure model quality, throughput or recovery after a Redis server restart.

## Start the local services

Copy [.env.example](.env.example) to `.env`. Start Redis and configure an OpenAI-compatible
chat server. The default is `http://127.0.0.1:8311/v1` with model `local-chat`. To work
without a model, start `npm run mock` in another terminal and set
`OPENAI_BASE_URL=http://127.0.0.1:18313/v1` in `.env`. Omit credentials for the mock.

Run the following commands in separate terminals. With exported variables, `npm start` and
`npm run worker` do the same work. npm scripts do not load `.env` automatically.

```sh
node --env-file=.env src/api.ts
node --env-file=.env src/worker.ts
```

Each worker uses a unique consumer ID. Start another worker with the same Redis URL,
namespace and model settings to share the load. A batch contains individual model requests
with bounded concurrency. A worker sends one POST per attempt to
`${OPENAI_BASE_URL}/chat/completions` with `stream: false` and one user message.
Only the worker configuration selects the destination. Redirects are rejected.

### Submit and poll

```sh
curl -i http://127.0.0.1:8312/jobs \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: brief-01' \
  -d '{"prompt":"Summarize why delivery ownership matters in one sentence."}'

curl http://127.0.0.1:8312/batches \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: review-01' \
  -d '{"prompts":["retry: busy","dead: bad input"]}'

curl http://127.0.0.1:8312/health
```

The first call returns `{"id":"…","deduplicated":false}` with a pollable `Location`.
The batch returns `ids` in input order. In the mock only, a prompt beginning with
`retry:` or `dead:` receives a 429 or 400 on its first occurrence in that process.

| HTTP route | Behavior |
| --- | --- |
| `POST /jobs`, `POST /batches` | 202 accepted, 200 repeated key and identical input, 409 changed input or endpoint. |
| `GET /jobs/{id}` | Status, attempts, replay count, timestamps and available output or error code. |
| `GET /jobs/{id}/events` | Last 64 transitions with Redis timestamps, stream IDs and worker IDs. |
| `GET /dead` | Up to 50 most recent dead job IDs. |
| `POST /jobs/{id}/replay` | Requeue a dead job with a fresh attempt budget, same ID and preserved history. No body. Returns 409 if the job is no longer dead. |
| `GET /health` | Queue depths, workers seen in ten seconds and cumulative transition counts. A healthy Redis connection can have zero workers. |

Submit JSON up to 512 KiB with an `Idempotency-Key` of 1–128 ASCII letters, digits or
`._:-`. Each prompt must be nonblank UTF-8 text of at most 8192 bytes. A batch accepts
1–32 prompts. Order and whitespace are significant. API responses omit the input prompt
field, but a model may repeat input in its output.

## Recovery mechanics

1. [Submission](src/jobs.ts) binds a key to a request fingerprint and ordered job IDs.
   A [Redis Lua script](https://redis.io/docs/latest/develop/programmability/eval-intro/)
   checks the binding, writes the jobs and appends stream references without interleaving.
2. [Workers](src/runner.ts) fill available slots using
   [XAUTOCLAIM](https://redis.io/docs/latest/commands/xautoclaim/) and
   [XREADGROUP](https://redis.io/docs/latest/commands/xreadgroup/) with `>`.
   The recovery cursor advances even on empty pages. Only unacknowledged entries remain
   eligible for takeover.
3. [Lease checks](src/delivery.ts) read the owner and delivery count with
   [XPENDING](https://redis.io/docs/latest/commands/xpending/), then check the job, stream ID and
   attempt. Each claim changes the delivery count, even if the worker name stays the same.
   Only starting a delivery consumes an attempt. The same script either renews via
   [XCLAIM JUSTID](https://redis.io/docs/latest/commands/xclaim/) or stores the result,
   [acknowledges the delivery](https://redis.io/docs/latest/commands/xack/) and deletes the
   entry. A stale worker cannot renew or complete after takeover. A failed renewal aborts
   the local HTTP call. The provider may still finish it.
4. [Retries](src/retry.ts) use Redis time and a sorted set. Network failures, timeouts,
   HTTP 408, 429 and 5xx use exponential delays capped at 60 seconds. Other HTTP failures,
   malformed completions and exhausted attempts become dead letters. A crash while running
   consumes an attempt. A manual replay creates a new stream entry.

| Setting | Default | Meaning |
| --- | ---: | --- |
| `PORT` | 8312 | API on IPv4 loopback |
| `QUEUE_NAMESPACE` | riq-local | Isolated set of keys under `riq:{namespace}:` |
| `CONCURRENCY` | 4 | Maximum simultaneous requests per worker |
| `VISIBILITY_MS` | 15000 | Minimum idle time for takeover. Renewals run at one third of this interval. |
| `REQUEST_TIMEOUT_MS` | 90000 | Model request and body deadline |
| `MAX_ATTEMPTS` | 3 | Starts allowed before a dead letter |
| `RETRY_MS` | 1000 | First delayed retry |

## Boundaries and verification

The API is for local command-line clients. It has no authentication and rejects requests
with an Origin header. Do not expose it publicly. Use a dedicated Redis namespace with one
consumer group and no external stream trimming. Jobs, prompts, outputs and key bindings
remain in Redis until you retire the namespace. Acknowledged stream entries are deleted.
Set Redis persistence and eviction policy for your durability needs. An atomic script prevents
interleaved updates but cannot make an external model invocation exactly once. Use a supervisor
to restart processes after a Redis disconnect.

```sh
npm run check
npm test
npm run test:redis
```

The first two commands need no Redis. The last requires `REDIS_URL` and exercises real
consumer groups, concurrent duplicates, slow calls, stale writers, retry ordering, HTTP
validation and process death. The mock listens only on loopback. No model secrets are required.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md) applies to the original code. Commercial use outside its terms requires separate permission. See [NOTICE](NOTICE) for scope and attribution.
