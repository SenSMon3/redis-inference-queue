# Redis inference queue

`POST /jobs` returns a job ID and a `Location` to poll. You can close the connection while a TypeScript worker calls an OpenAI-compatible model. Redis Streams keeps track of unfinished jobs.

[简体中文](README.zh-CN.md) · [Watch a worker take over a job](https://sensmon3.github.io/redis-inference-queue/) · [Two submissions, one refund job](https://sensmon3.github.io/demos/refund/?lang=en) · [Experiment code](examples/experiment.ts)

## Submit a job locally

Use npm, Node.js 24 (or 22.x from 22.18 onward) and a disposable Redis 7+ instance. If you have Docker, start Redis with `docker run --rm -p 127.0.0.1:6379:6379 redis:7.2-alpine`.

Run `npm ci` and copy [.env.example](.env.example) to `.env`. Pick a model endpoint.

- **Mock server.** Run `npm run mock` in its own terminal. Set `OPENAI_BASE_URL=http://127.0.0.1:18313/v1` in `.env` and leave the API key unset.
- **Local gateway.** The defaults are `http://127.0.0.1:8311/v1` and `local-chat`.

Start the API and the worker in separate terminals, one command in each.

```sh
node --env-file=.env src/api.ts
node --env-file=.env src/worker.ts
```

If you already exported the variables, `npm start` and `npm run worker` also work. Neither npm script loads `.env` on its own.

```sh
curl -i http://127.0.0.1:8312/jobs \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: brief-01' \
  -d '{"prompt":"Summarize why delivery ownership matters in one sentence."}'

curl http://127.0.0.1:8312/batches \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: review-01' \
  -d '{"prompts":["retry: busy","dead: bad input"]}'

curl http://127.0.0.1:8312/health
```

The first response includes `{"id":"…","deduplicated":false}`. Poll the URL in `Location` to read the answer. The batch endpoint returns `ids` in input order. On first use in a mock server process, `retry:` triggers a 429 and `dead:` triggers a 400.

Each prompt gets a separate request. A worker sends one user message with `stream: false` to `${OPENAI_BASE_URL}/chat/completions` on each attempt. Only the worker sets the URL. It rejects redirects.

## Retrying a submission

Reuse the same `Idempotency-Key` if you missed the HTTP response. [The submission script](src/jobs.ts) binds the key to the endpoint, input and ordered job IDs in one [Redis Lua operation](https://redis.io/docs/latest/develop/programmability/eval-intro/).

| Request | HTTP response |
| --- | --- |
| New key on `POST /jobs` or `POST /batches` | 202 with new IDs |
| Same key, endpoint and input | 200 with the original IDs |
| Same key with different input, ordering, whitespace or endpoint | 409 |

Use 1–128 ASCII letters, digits or `._:-` for the key. The JSON body can be up to 512 KiB. Send 1–32 prompts per batch. Each prompt must be nonblank UTF-8 text, at most 8192 bytes.

Reusing a job ID doesn’t guarantee a single model charge. If a worker dies after the provider responds but before Redis records the result, its replacement has to call the provider again.

### Inspect or replay a job

| Route | Result |
| --- | --- |
| `GET /jobs/{id}` | Status, attempts, replays, timestamps and any output or error code |
| `GET /jobs/{id}/events` | Last 64 transitions with Redis timestamps, stream IDs and worker IDs |
| `GET /dead` | Up to 50 recent dead job IDs |
| `POST /jobs/{id}/replay` | Requeue a dead job with a new stream entry and attempt budget. Preserves the ID and history. Send no body. Returns 409 if the job is no longer dead. |
| `GET /health` | Queue depths, transition totals and workers seen in the last ten seconds. Redis can be healthy with no workers. |

## Reproduce a worker crash

Run this against a disposable Redis. The [experiment](examples/experiment.ts) starts its own API, mock server and two workers. It uses a random namespace and cleans up only its own keys.

```sh
npm ci
export REDIS_URL=redis://127.0.0.1:6379/0
npm run experiment
```

In PowerShell, replace the `export` line with `$env:REDIS_URL = 'redis://127.0.0.1:6379/0'`.

In the [recorded run](docs/trace.js), worker A received HTTP 200 and exited with code 86 before saving the answer. Worker B claimed the pending entry. The provider saw two calls for that job and Redis stored one result.

Two more jobs exercised automatic retry after a 429 and manual replay after a 400. A separate reader verified all three results after both workers exited. The mock received six calls in total. No entries remained pending.

`npm run experiment -- --write` refreshes the recording. The mock echoes the prompt. This run covers worker recovery only. It doesn't measure throughput, model quality or recovery after a Redis restart.

## Running multiple workers

Start another worker with the same Redis URL, namespace and model settings. Each gets its own consumer ID. Use one consumer group and don't trim the stream externally.

[Workers](src/runner.ts) claim idle entries with [XAUTOCLAIM](https://redis.io/docs/latest/commands/xautoclaim/) and read new ones with [XREADGROUP](https://redis.io/docs/latest/commands/xreadgroup/) and `>`. The recovery cursor advances even across empty pages.

[Lease checks](src/delivery.ts) compare the job, stream ID and attempt with the owner and delivery count from [XPENDING](https://redis.io/docs/latest/commands/xpending/). A takeover changes the count even if the consumer name is reused. The old worker can no longer renew or save. Losing a renewal cancels the local HTTP call, though the provider may finish it.

The [delivery script](src/delivery.ts) either renews with [XCLAIM JUSTID](https://redis.io/docs/latest/commands/xclaim/) or saves the result, [acknowledges](https://redis.io/docs/latest/commands/xack/) and removes the stream entry. Starting work consumes an attempt, including one interrupted by a crash. Claiming alone doesn't.

[Delayed retries](src/retry.ts) use Redis time and a sorted set. Network errors, timeouts, HTTP 408, 429 and 5xx back off exponentially up to 60 seconds. Other HTTP failures, malformed completions and exhausted attempts go to the dead-letter list.

| Setting | Default | Effect |
| --- | ---: | --- |
| `PORT` | 8312 | API port on IPv4 loopback |
| `QUEUE_NAMESPACE` | riq-local | Key prefix `riq:{namespace}:` |
| `CONCURRENCY` | 4 | Concurrent requests per worker |
| `VISIBILITY_MS` | 15000 | Idle time before takeover. Renew every third of this interval. |
| `REQUEST_TIMEOUT_MS` | 90000 | Deadline for a model request and response body |
| `MAX_ATTEMPTS` | 3 | Allowed starts per job |
| `RETRY_MS` | 1000 | Initial retry delay in milliseconds |

### Local use and retention

Keep the API private. It has no authentication and rejects requests with an `Origin` header. Redis retains jobs, prompts, outputs and key bindings until you clear the namespace. API responses omit the prompt field, but a model can echo the input. Configure persistence and eviction for the data you need to retain. Use a supervisor to restart processes after a Redis disconnect.

## Tests

```sh
npm run check
npm test
npm run test:redis
```

Only the last command needs `REDIS_URL`. It exercises real consumer groups, concurrent submissions, slow responses, stale writes, retry ordering, HTTP validation and worker crashes. The [test setup](CONTRIBUTING.md) uses a local mock and needs no model credentials.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md) applies to the original code. Commercial use outside its terms requires separate permission. See [NOTICE](NOTICE) for scope and attribution.
