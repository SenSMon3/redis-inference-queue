# Redis inference queue

一个用 TypeScript 和 Redis Streams 写的推理队列。向 `POST /jobs` 提交请求，拿到任务 ID 后就可以断开连接。工作进程负责调用兼容 OpenAI 的聊天接口。

[录制任务交接](docs/index.html) · [实验代码](examples/experiment.ts) · [English](README.md)

## 一个任务，两次模型调用，只存了一份结果

1. A 拿到模型的 HTTP 200 响应，还没保存结果就退出了。Redis 中仍有一条待确认消息。
2. 客户端拿相同的幂等键和请求内容重试，拿到原来的任务 ID。复用键却改了请求内容，会收到 HTTP 409。
3. B [接手原消息](src/delivery.ts)，再次调用模型，写入结果。只有持有当前租约的进程能提交。

实验在本机运行 Redis 和模拟模型服务。幂等键可以避免重复建任务，无法保证上游只计费一次。

## 复现故障

需要 Node.js 22.18+ 或 24、npm 和一个可随时丢弃的 Redis 7+ 实例。有 Docker 的话，先运行 `docker run --rm -p 127.0.0.1:6379:6379 redis:7.2-alpine`，然后另开终端。

```sh
npm ci
export REDIS_URL=redis://127.0.0.1:6379/0
npm run experiment -- --write
```

PowerShell 中把 `export` 那行换成 `$env:REDIS_URL = 'redis://127.0.0.1:6379/0'`。

实验会创建随机命名空间，在本机启动 API 和返回固定结果的模拟聊天服务，再先后启动两个工作进程。每一步都会核对操作结果，结束时只清理这次实验写入的 Redis 键。运行结束后，打开 `docs/replay.html` 看回放。原始数据在 `docs/trace.js`。

| 实验步骤 | 预期结果 |
| --- | --- |
| A 收到成功响应后以状态码 86 退出 | 留下一条待确认消息，回答尚未保存。 |
| 同一个键先提交原提示词，再换提示词 | 第一次返回 HTTP 200 和原任务 ID，第二次返回 HTTP 409。 |
| B 接手同一个流条目 | 第一个任务调用模型两次，保存一份结果。 |
| 另外两个任务分别收到 HTTP 429 和 400 | 一个进入延迟重试，另一个进入死信列表。 |
| 自动重试和人工重放完成 | 三个任务都成功，模拟服务总共收到六次调用。 |
| 两个工作进程退出后，独立读取程序再查 Redis | 三份结果全部相符，待确认消息为零。 |

模拟服务会回显输入。这组实验验证处理流程，没有测量模型质量、吞吐量或 Redis 重启后的恢复情况。

## 启动本地服务

把 [.env.example](.env.example) 复制为 `.env`，启动 Redis，再配置一个兼容 OpenAI 接口的聊天服务。默认地址是 `http://127.0.0.1:8311/v1`，模型名是 `local-chat`。

不接模型也能试。另开终端运行 `npm run mock`，在 `.env` 中设置 `OPENAI_BASE_URL=http://127.0.0.1:18313/v1`，不需要密钥。

在两个终端分别运行下面两条命令。若已把配置导出为环境变量，也可以用 `npm start` 和 `npm run worker`。npm 脚本不会自动读取 `.env`。

```sh
node --env-file=.env src/api.ts
node --env-file=.env src/worker.ts
```

每个工作进程都有独立的消费者 ID。再启动一个使用相同 Redis 地址、命名空间和模型配置的进程，就能一起处理队列。

批量提交的任务会在并发上限内分别调用模型。每次尝试向 `${OPENAI_BASE_URL}/chat/completions` 发送一次 POST，带一条用户消息和 `stream: false`。请求地址只由工作进程的配置决定，不接受重定向。

### 提交和查询

```sh
curl -i http://127.0.0.1:8312/jobs \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: brief-01' \
  -d '{"prompt":"Summarize why delivery ownership matters in one sentence."}'

curl http://127.0.0.1:8312/batches \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: review-01' \
  -d '{"prompts":["retry: busy","dead: bad input"]}'

curl http://127.0.0.1:8312/health
```

第一条请求返回 `{"id":"…","deduplicated":false}`，按响应头 `Location` 中的地址轮询即可。批量接口按输入顺序返回 `ids`。在模拟服务里，进程首次收到以 `retry:` 或 `dead:` 开头的提示词时，会分别返回 429 或 400。

| 接口 | 行为 |
| --- | --- |
| `POST /jobs`、`POST /batches` | 新任务返回 202。同一个键和相同输入返回 200。沿用原键但换了内容或接口，返回 409。 |
| `GET /jobs/{id}` | 查看状态、尝试次数、重放次数、时间戳，以及已有的结果或错误码。 |
| `GET /jobs/{id}/events` | 最近 64 条状态变更，含 Redis 时间戳、流条目 ID 和工作进程 ID。 |
| `GET /dead` | 最近最多 50 个死信任务 ID。 |
| `POST /jobs/{id}/replay` | 无需请求体。重新入队并重置尝试次数上限，保留原 ID 和历史。任务已离开死信列表则返回 409。 |
| `GET /health` | 队列深度、最近十秒内出现过的工作进程和状态变更累计次数。Redis 连接正常时，工作进程数也可能是零。 |

JSON 请求体上限 512 KiB。`Idempotency-Key` 长度为 1 到 128 个字符，只能用 ASCII 字母、数字和 `._:-`。每条提示词必须是非空白 UTF-8 文本，最多 8192 字节。每批接受 1 到 32 条，顺序和空白都会影响判重。API 响应省略输入字段，但模型的回答可能重复用户输入。

## 一个任务怎样恢复

1. [提交任务](src/jobs.ts)时，幂等键会绑定请求指纹和有序任务 ID。一段 [Redis Lua 脚本](https://redis.io/docs/latest/develop/programmability/eval-intro/)依次核对绑定、写入任务、追加流引用，其他更新无法插入这几个步骤。
2. [工作进程](src/runner.ts)有空位时，用 [XAUTOCLAIM](https://redis.io/docs/latest/commands/xautoclaim/) 接手超时消息，用带 `>` 的 [XREADGROUP](https://redis.io/docs/latest/commands/xreadgroup/) 读取新消息。恢复游标即使读到空页也会继续推进。只有未确认的条目可以被接手。
3. [租约检查](src/delivery.ts)先用 [XPENDING](https://redis.io/docs/latest/commands/xpending/) 查看持有者和投递次数，再核对任务、条目和尝试次数。即使两个进程同名，重新领取也会改变投递次数。只有开始执行才消耗一次尝试机会。脚本可以通过 [XCLAIM JUSTID](https://redis.io/docs/latest/commands/xclaim/) 续租，也可以一并保存结果、[确认消息](https://redis.io/docs/latest/commands/xack/)并删除条目。接手后，旧进程不能再续租或写入结果。续租失败时会终止本地 HTTP 请求，模型服务可能仍在计算。
4. [延迟重试](src/retry.ts)使用 Redis 时间和有序集合。网络故障、超时、HTTP 408、429 和 5xx 会按指数退避重试，最长等 60 秒。其他 HTTP 错误、响应格式错误或尝试次数耗尽都会进入死信列表。运行中崩溃也会消耗一次机会。人工重放会创建新的流条目。

| 配置 | 默认值 | 用途 |
| --- | ---: | --- |
| `PORT` | 8312 | API 仅监听 IPv4 本机回环地址。 |
| `QUEUE_NAMESPACE` | riq-local | 各命名空间使用独立的 `riq:{namespace}:` 键前缀。 |
| `CONCURRENCY` | 4 | 每个进程最多同时发送多少次请求。 |
| `VISIBILITY_MS` | 15000 | 消息至少空闲多久才能被接手。每隔该值的三分之一续租一次。 |
| `REQUEST_TIMEOUT_MS` | 90000 | 模型请求及响应体读取的总时限。 |
| `MAX_ATTEMPTS` | 3 | 进入死信列表前最多启动几次。 |
| `RETRY_MS` | 1000 | 第一次重试前的等待时间，单位为毫秒。 |

## 运行边界和测试

API 面向本机命令行客户端，没有鉴权，会拒绝带 `Origin` 请求头的访问。请勿暴露到公网。使用独立的 Redis 命名空间和单个消费者组，不要从外部裁剪流。

已确认的流条目会被删除，任务、提示词、输出和幂等键绑定则会保留到清理命名空间为止。按需要配置 Redis 持久化和淘汰策略。原子脚本能防止并发写入互相干扰，但外部模型调用仍可能重复。Redis 断开后，建议用进程管理器重启服务。

```sh
npm run check
npm test
npm run test:redis
```

前两条命令不依赖 Redis。最后一条需要设置 `REDIS_URL`，覆盖真实消费者组、并发重复提交、慢响应、旧进程写入、重试顺序、HTTP 参数校验和进程崩溃。模拟服务只监听本机，不需要模型密钥。

## 许可

原创代码采用 [PolyForm Noncommercial 1.0.0](LICENSE.md)。协议允许范围以外的商用需另行授权。适用范围和署名见 [NOTICE](NOTICE)。
