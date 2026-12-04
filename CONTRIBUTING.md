# Exercise the worker handoff

Use Node 24 and a disposable Redis 7 instance. Start Redis in one terminal.

~~~sh
docker run --rm -p 127.0.0.1:6379:6379 redis:7.2-alpine
~~~

Run the checks from the checkout in a second terminal.

~~~sh
npm ci --ignore-scripts
export REDIS_URL=redis://127.0.0.1:6379/0
npm run check
npm test
npm run test:redis
npm run experiment
~~~

PowerShell uses `$env:REDIS_URL = 'redis://127.0.0.1:6379/0'`.
The integration tests need real consumer groups. The experiment deliberately
exits a worker after a mock HTTP response and checks the pending list.

When changing leases, try two workers with the same name. Take over an entry,
pause before the new worker starts its model call and let the old one try to
renew or finish. Include the stream ID, delivery count and attempt number in
a report. Replace prompts and outputs with short fixtures.

Run `npm run experiment -- --write` and open `docs/replay.html` to review your run.
Run `npm test` again to verify the saved `docs/trace.js`.
