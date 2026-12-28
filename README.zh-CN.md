# Redis 推理队列

用 TypeScript 写的异步推理队列。客户端通过 HTTP 提交提示词，拿到任务 ID 后就可以断开连接，稍后再查结果。worker 调用兼容 OpenAI 的 Chat Completions 接口，重启后能从 Redis Streams 接手未完成的任务。

[English](README.md) · [任务接管演示](https://sensmon3.github.io/redis-inference-queue/?lang=zh) · [配置示例](.env.example)

## 提交任务

需要 Node.js 24 或更高版本，22.x 系列从 22.18 起也可以。准备一个测试用的 Redis 7 或更高版本。用 Docker 可以直接运行 `docker run --rm -p 127.0.0.1:6379:6379 redis:7.2-alpine`。

在仓库根目录执行 `npm ci`，把 [.env.example](.env.example) 复制为 `.env`。先用本地回显服务，把 `OPENAI_BASE_URL` 改成 `http://127.0.0.1:18313/v1`，密钥留空。

打开三个终端，每个终端运行一行。

```sh
npm run mock
node --env-file=.env src/api.ts
node --env-file=.env src/worker.ts
```

再开一个终端提交请求。

```sh
curl -i http://127.0.0.1:8312/jobs \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: brief-01' \
  -d '{"prompt":"Summarize the release notes."}'
```

第一次请求返回 `202 Accepted`。把响应头 `Location` 里的 `/jobs/…` 拼在 `http://127.0.0.1:8312` 后面，用 GET 查询。任务成功后，结果里会有 `"output": "Echo: Summarize the release notes."`。

接入模型时，改好 `.env` 里的 `OPENAI_BASE_URL` 和 `OPENAI_MODEL`，重启 worker。默认值指向本机 8311 端口的 `local-chat`。每次尝试会向 `/chat/completions` 发一条非流式请求。worker 不跟随重定向。

## 重复提交

没收到第一次请求的响应，可以带上同一个 `Idempotency-Key` 再发一次。[Redis 脚本](src/jobs.ts) 一次写入这个键和按顺序排列的任务 ID。

| 同一个键的用法 | 返回结果 |
| --- | --- |
| 首次提交 | `202`，返回新 ID |
| 接口、提示词和顺序都一样 | `200`，返回原 ID |
| 换了接口，改了提示词或调整了顺序 | `409` |

同一个任务仍然可能产生两次模型费用。比如模型已经答完，worker 还没把结果写进 Redis 就退出了，接手的 worker 会再请求一次。[这次运行记录](docs/trace.js) 里，该任务调用了两次模型服务，最后存了一份结果。

键长 1～128 个字符，可用英文字母、数字和 `._:-`。请求体最多 512 KiB。单条提示词不能为空或全是空白，按 UTF-8 编码最多 8192 字节。

## 批量提交和失败重试

`POST /batches` 一次接收 1～32 条提示词，返回的 `ids` 和输入顺序一致。每条提示词独立执行。

```sh
curl http://127.0.0.1:8312/batches \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: review-01' \
  -d '{"prompts":["retry: busy","dead: bad input"]}'
```

本地回显服务第一次收到以 `retry:` 开头的提示词时返回 429，队列会自动重试。以 `dead:` 开头的第一次返回 400，任务进入死信列表。向 `/jobs/{id}/replay` 发一个空请求体的 POST 就能重新排队，保留原 ID 和历史，重新计算可尝试次数。

| 接口 | 查询内容 |
| --- | --- |
| `GET /jobs/{id}` | 状态、尝试次数、重放次数、时间和结果或错误 |
| `GET /jobs/{id}/events` | 最近 64 次状态变化，包含消息 ID 和 worker ID |
| `GET /dead` | 最近进入死信列表的最多 50 个任务 ID |
| `GET /health` | 队列长度、计数器和最近十秒出现过的 worker |

遇到网络错误、超时或 HTTP 408、429、5xx 时，重试间隔按指数增加，最长 60 秒。其他 HTTP 错误、回复格式错误和用完尝试次数的任务都需要手动重放。

## worker 退出后如何接手

装好 npm 依赖，指定一个测试用的 Redis，就能运行[故障恢复实验](examples/experiment.ts)。脚本单独启动 API、两个 worker 和回显服务，使用独立的 Redis 键前缀。

```sh
export REDIS_URL=redis://127.0.0.1:6379/0
npm run experiment
```

PowerShell 里第一行改用 `$env:REDIS_URL = 'redis://127.0.0.1:6379/0'`。脚本会依次测试崩溃接管、自动重试和手动重放。两个 worker 退出后，脚本再读回三份结果，只清理自己写入的键。要更新演示数据，在命令末尾加 `-- --write`。

加开 worker 时，Redis 地址、键前缀和模型配置保持一致。每个 worker 会生成自己的消费者 ID。使用同一个消费组，别在外部裁剪消息流。

[worker](src/runner.ts) 用 [XAUTOCLAIM](https://redis.io/docs/latest/commands/xautoclaim/) 接手长时间没更新的消息。[写入脚本](src/delivery.ts) 在续租和保存前都会校验当前消费者和投递次数。任务被接手后，原 worker 就不能再写入结果。开始执行才消耗一次尝试次数，单独认领不扣次数。

| 配置 | 默认值 |
| --- | ---: |
| `PORT` 监听端口 | 8312 |
| `QUEUE_NAMESPACE` 键前缀 | riq-local |
| `CONCURRENCY` 单个 worker 的并发数 | 4 |
| `VISIBILITY_MS` 接管前的空闲时间 | 15000 |
| `REQUEST_TIMEOUT_MS` 请求超时 | 90000 |
| `MAX_ATTEMPTS` 最多尝试次数 | 3 |
| `RETRY_MS` 初始重试间隔 | 1000 |

API 只监听本机，没有身份验证，会拒绝带 `Origin` 请求头的请求。清理对应的键之前，Redis 会保留提示词、输出和幂等键记录。请按数据保留需求设置持久化和淘汰策略。Redis 断开后，可以用进程管理器重启 worker。

## 测试

本地运行 `npm run check` 和 `npm test`。运行 `npm run test:redis` 前要设置 `REDIS_URL`。[测试环境](CONTRIBUTING.md) · [退款流程演示](https://sensmon3.github.io/demos/refund/?lang=zh)

## 许可

原创代码采用 [PolyForm Noncommercial 1.0.0](LICENSE.md)。协议允许范围以外的商用需另行授权。适用范围和署名见 [NOTICE](NOTICE)。
