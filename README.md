# Redis inference queue

A TypeScript job queue for OpenAI-compatible Chat Completions. Submit a prompt over HTTP and poll for the answer. Workers use Redis Streams to pick up unfinished jobs after a restart.

[简体中文](README.zh-CN.md) · [Worker recovery demo](https://sensmon3.github.io/redis-inference-queue/) · [Configuration](.env.example)

## Submit a job

Use Node.js 24 or newer, or Node.js 22.18+ on the 22.x line. Start a disposable Redis 7+ instance. With Docker, run `docker run --rm -p 127.0.0.1:6379:6379 redis:7.2-alpine`.

Run `npm ci` in the checkout. Copy [.env.example](.env.example) to `.env` and set `OPENAI_BASE_URL=http://127.0.0.1:18313/v1` to use the local echo server. Leave the API key unset.

Start these in three separate terminals.

```sh
npm run mock
node --env-file=.env src/api.ts
node --env-file=.env src/worker.ts
```

Send a prompt from a fourth terminal.

```sh
curl -i http://127.0.0.1:8312/jobs \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: brief-01' \
  -d '{"prompt":"Summarize the release notes."}'
```

The first response is `202 Accepted`. Copy the `/jobs/…` path from the `Location` header and append it to `http://127.0.0.1:8312`. Once the job succeeds, a GET on that URL returns `"output": "Echo: Summarize the release notes."`.

For a real model, set `OPENAI_BASE_URL` and `OPENAI_MODEL` in `.env` and restart the worker. The defaults point to `local-chat` on port 8311. Each attempt sends one non-streaming request to `/chat/completions`. The worker rejects redirects.

## Retrying a request

Keep the same `Idempotency-Key` if you lost the response. [One Redis script](src/jobs.ts) saves the key and ordered job IDs together.

| With this key | HTTP response |
| --- | --- |
| First submission | `202` with new IDs |
| Same endpoint and prompts, in order | `200` with the original IDs |
| Different endpoint, prompt text or order | `409` |

A job can still cost two model calls. If a worker dies between the provider response and the Redis write, its replacement repeats the request. The [recorded run](docs/trace.js) shows two calls and one stored result for that job.

Keys accept 1–128 ASCII letters, digits or `._:-`. The body limit is 512 KiB. Each prompt must be nonblank and fit in 8192 UTF-8 bytes.

## Batches and failed jobs

`POST /batches` accepts 1–32 prompts and returns `ids` in submission order. Each prompt runs independently.

```sh
curl http://127.0.0.1:8312/batches \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: review-01' \
  -d '{"prompts":["retry: busy","dead: bad input"]}'
```

The mock replies with a 429 on the first attempt for `retry:` and a 400 for `dead:`. The first job retries automatically. The second goes to the dead-letter list. Send `POST /jobs/{id}/replay` with an empty body to retry it under the same ID. Replay preserves the history and resets the attempt budget.

| Route | Result |
| --- | --- |
| `GET /jobs/{id}` | State, attempts, replays, timestamps and output or error |
| `GET /jobs/{id}/events` | Last 64 transitions, including stream and worker IDs |
| `GET /dead` | Up to 50 recent dead job IDs |
| `GET /health` | Queue depths, counters and workers seen in the last ten seconds |

The worker retries network errors, timeouts and HTTP 408, 429 and 5xx responses with exponential backoff capped at 60 seconds. Other HTTP errors, malformed replies and exhausted retries require manual replay.

## Worker recovery

To reproduce a crash without a model, run the [experiment](examples/experiment.ts) against a disposable Redis after `npm ci`. It starts its own API, two workers and an echo server in a separate namespace.

```sh
export REDIS_URL=redis://127.0.0.1:6379/0
npm run experiment
```

In PowerShell, use `$env:REDIS_URL = 'redis://127.0.0.1:6379/0'`. The experiment checks the crash, retry and manual replay cases. It verifies three results after both workers exit and cleans up its own keys. Add `-- --write` to update the demo recording.

For additional workers, use the same Redis URL, namespace and model settings. Each worker gets a different consumer ID. Keep one consumer group and avoid trimming the stream externally.

[Workers](src/runner.ts) claim idle messages with [XAUTOCLAIM](https://redis.io/docs/latest/commands/xautoclaim/). The [delivery script](src/delivery.ts) checks the current owner and delivery count before renewing or saving. A stale worker can no longer commit its answer. Starting a job spends one attempt. Claiming it alone doesn't.

| Setting | Default |
| --- | ---: |
| `PORT` | 8312 |
| `QUEUE_NAMESPACE` | riq-local |
| `CONCURRENCY` per worker | 4 |
| `VISIBILITY_MS` before takeover | 15000 |
| `REQUEST_TIMEOUT_MS` | 90000 |
| `MAX_ATTEMPTS` | 3 |
| `RETRY_MS` initial delay | 1000 |

The API listens on loopback, has no authentication and rejects requests with an `Origin` header. Redis retains prompts, outputs and key bindings until you clear the namespace. Set persistence and eviction policies accordingly. Use a supervisor to restart workers after a Redis disconnect.

## Tests

Run `npm run check` and `npm test` locally. Set `REDIS_URL` before `npm run test:redis`. [Test setup](CONTRIBUTING.md) · [Refund workflow](https://sensmon3.github.io/demos/refund/?lang=en)

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md) applies to the original code. Commercial use outside its terms requires separate permission. See [NOTICE](NOTICE) for scope and attribution.
