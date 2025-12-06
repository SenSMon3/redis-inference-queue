# Redis inference queue

Run a loopback HTTP job API and independent TypeScript workers against Redis Streams.
The upstream implements the OpenAI chat completions endpoint.

Development requires Node.js 22.18+ or 24+ and Redis 7+. Run `npm ci`, `npm run check`, then `npm test`.

Point `REDIS_URL` at a disposable Redis 7+ instance. Run `npm run experiment -- --write`
to save the local run in `docs/trace.js`. If this checkout includes the browser player,
open `docs/replay.html` after the command finishes.
