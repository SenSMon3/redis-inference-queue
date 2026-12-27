# Redis 推理队列

向 `POST /jobs` 提交提示词，记下任务 ID 和响应头里的 `Location` 就可以断开连接。后台的 TypeScript worker 负责调用兼容 OpenAI 的模型服务，Redis Streams 记录还没处理完的任务。

[English](README.md) · [回放任务交接](https://sensmon3.github.io/redis-inference-queue/?lang=zh) · [同一张工单提交两次](https://sensmon3.github.io/demos/refund/?lang=zh) · [实验代码](examples/experiment.ts)

## 提交第一条任务

需要 npm、Node.js 24（或 22.x，最低 22.18）和 Redis 7+。用 Docker 的话，运行 `docker run --rm -p 127.0.0.1:6379:6379 redis:7.2-alpine` 启动临时实例。

运行 `npm ci`，把 [.env.example](.env.example) 复制为 `.env`。

- 模拟服务需要另开终端运行 `npm run mock`，在 `.env` 里设置 `OPENAI_BASE_URL=http://127.0.0.1:18313/v1`，密钥留空。
- 本地网关的默认地址是 `http://127.0.0.1:8311/v1`，模型名是 `local-chat`。

API 和 worker 各用一个终端启动。

```sh
node --env-file=.env src/api.ts
node --env-file=.env src/worker.ts
```

如果已经导出了环境变量，也可以用 `npm start` 和 `npm run worker`。这两个 npm 脚本不会自己读 `.env`。

```sh
curl -i http://127.0.0.1:8312/jobs \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: brief-01' \
  -d '{"prompt":"Summarize why delivery ownership matters in one sentence."}'

curl http://127.0.0.1:8312/batches \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: review-01' \
  -d '{"prompts":["retry: busy","dead: bad input"]}'

curl http://127.0.0.1:8312/health
```

第一条请求返回 `{"id":"…","deduplicated":false}`，轮询 `Location` 里的地址即可查结果。批量接口按输入顺序返回 `ids`。模拟服务首次收到以 `retry:` 或 `dead:` 开头的提示词时，会分别返回 429 或 400。

批量提交后，每条提示词仍会单独请求模型。每次尝试只发一条用户消息，设置 `stream: false`。目标地址 `${OPENAI_BASE_URL}/chat/completions` 由 worker 的配置决定，不接受重定向。

## 重复提交

如果没收到上一次的 HTTP 响应，重发时沿用原来的 `Idempotency-Key`。[提交逻辑](src/jobs.ts)用一段 [Redis Lua 脚本](https://redis.io/docs/latest/develop/programmability/eval-intro/)把这个键和请求的接口、内容、按顺序生成的任务 ID 绑定在一起。

| 请求 | 响应 |
| --- | --- |
| 在 `POST /jobs` 或 `POST /batches` 使用新键 | 202，返回新任务 ID |
| 键、接口和输入完全相同 | 200，返回原来的 ID |
| 沿用原键，但改了内容、顺序、空白或接口 | 409 |

键长 1 到 128 个字符，只能用 ASCII 字母、数字和 `._:-`。JSON 请求体上限 512 KiB，每批 1 到 32 条。每条提示词都要有实际内容，按 UTF-8 编码后最多 8192 字节。

同一个任务仍可能产生两笔模型费用。例如，模型已经返回结果，worker 却在写入 Redis 前退出了。下一个 worker 接手后得再调用一次模型。

### 查询和重放

| 接口 | 返回内容或操作 |
| --- | --- |
| `GET /jobs/{id}` | 状态、尝试和重放次数、时间戳，以及已有的结果或错误码 |
| `GET /jobs/{id}/events` | 最近 64 次状态变更，含 Redis 时间戳、流条目 ID 和 worker ID |
| `GET /dead` | 最近进入死信列表的任务 ID，最多 50 个 |
| `POST /jobs/{id}/replay` | 无需请求体。为死信任务创建新流条目，重置可尝试次数，保留原 ID 和历史。任务已离开死信列表时返回 409。 |
| `GET /health` | 队列深度、各类状态变更总数和最近十秒内出现过的 worker。Redis 连接正常时，worker 数量也可能是零。 |

## 复现 worker 崩溃

请用临时 Redis 实例。[实验脚本](examples/experiment.ts)会启动自己的 API、本机模拟服务和两个 worker。每次运行都用随机命名空间，结束后只清理这次写入的键。

```sh
npm ci
export REDIS_URL=redis://127.0.0.1:6379/0
npm run experiment
```

在 PowerShell 里把 `export` 那行换成 `$env:REDIS_URL = 'redis://127.0.0.1:6379/0'`。

[这次录制](docs/trace.js)里，A 收到 HTTP 200 后，还没保存答案就以状态码 86 退出了。B 接手那条未确认的消息。模型一共收到两次请求，Redis 里只存了一份答案。

另外两个任务分别遇到 429 和 400。前者自动重试，后者进入死信列表后由人重放。两个 worker 退出后，脚本另开连接读回三份结果，内容全部相符，没有待确认消息。模拟服务总共收到了六次请求。

运行 `npm run experiment -- --write` 可以更新录制数据。模拟服务只会回显输入。这次实验没测吞吐量、模型质量或 Redis 重启后的恢复情况。

## 多个 worker 共用队列

再启动一个 worker，使用相同的 Redis 地址、命名空间和模型配置。每个进程都有独立的消费者 ID。请用一个消费者组，不要在外部裁剪消息流。

[worker](src/runner.ts) 用 [XAUTOCLAIM](https://redis.io/docs/latest/commands/xautoclaim/) 接手空闲超时的条目，用带 `>` 的 [XREADGROUP](https://redis.io/docs/latest/commands/xreadgroup/) 读新消息。恢复时即使读到空页，游标也会继续前进。

[检查租约](src/delivery.ts)时，脚本用 [XPENDING](https://redis.io/docs/latest/commands/xpending/) 读取持有者和投递次数，再核对任务、流条目 ID 和尝试次数。即使新旧进程同名，重新领取也会改变投递次数。旧进程无法再续租或写入结果。续租失败会取消本地 HTTP 请求，模型端可能还在计算。

脚本要么用 [XCLAIM JUSTID](https://redis.io/docs/latest/commands/xclaim/) 续租，要么一次性保存结果、[确认消息](https://redis.io/docs/latest/commands/xack/)并删除流条目。只领取消息不消耗尝试次数，开始执行后哪怕进程崩溃也算一次。

[延迟重试](src/retry.ts)使用 Redis 时间和有序集合。网络错误、超时、HTTP 408、429 和 5xx 按指数退避重试，最长等 60 秒。其他 HTTP 错误、响应格式错误或可用次数耗尽的任务会进入死信列表。

| 配置 | 默认值 | 用途 |
| --- | ---: | --- |
| `PORT` | 8312 | API 监听的本机 IPv4 端口 |
| `QUEUE_NAMESPACE` | riq-local | 键前缀 `riq:{namespace}:` |
| `CONCURRENCY` | 4 | 每个 worker 的并发请求上限 |
| `VISIBILITY_MS` | 15000 | 消息至少空闲多久才能被接手。每隔该时长的三分之一续租一次。 |
| `REQUEST_TIMEOUT_MS` | 90000 | 请求模型并读完响应体的总时限 |
| `MAX_ATTEMPTS` | 3 | 每个任务允许开始执行的次数 |
| `RETRY_MS` | 1000 | 第一次重试前等多少毫秒 |

### 访问和数据保留

API 没有鉴权，会拒绝带 `Origin` 请求头的访问。请只在本机使用。任务、提示词、输出和幂等键绑定都会保留到清理命名空间为止。接口不会单独返回提示词，但模型可能在回答里重复原文。请按需配置 Redis 的持久化和淘汰策略。Redis 连接断开后，建议用进程管理器重启服务。

## 测试

```sh
npm run check
npm test
npm run test:redis
```

只有最后一条命令需要 `REDIS_URL`。它会用真实消费者组测试并发提交、慢响应、旧进程写入、重试顺序、HTTP 参数校验和进程崩溃。[测试环境](CONTRIBUTING.md)只用本机模拟服务，不需要模型密钥。

## 许可

原创代码采用 [PolyForm Noncommercial 1.0.0](LICENSE.md)。协议允许范围以外的商用需另行授权。适用范围和署名见 [NOTICE](NOTICE)。
