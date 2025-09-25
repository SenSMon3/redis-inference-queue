import { BodyLimit, readJson } from "./body.ts"
import type { Settings } from "./config.ts"

export class ChatError extends Error {
  readonly retryable: boolean
  constructor(code: string, retryable: boolean) {
    super(code)
    this.retryable = retryable
  }
}

export async function chat(config: Settings, prompt: string): Promise<string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (config.apiKey) headers.Authorization = "Bearer " + config.apiKey
  const signal = AbortSignal.timeout(config.timeoutMs)
  let response: Response
  try {
    response = await fetch(config.endpoint, {
      method: "POST",
      redirect: "error",
      headers,
      signal,
      body: JSON.stringify({
        model: config.model,
        stream: false,
        messages: [{ role: "user", content: prompt }]
      })
    })
  } catch {
    throw new ChatError(signal.aborted ? "timeout" : "network", true)
  }
  const { status } = response
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new ChatError(`http_${status}`, status === 408 || status === 429 || status >= 500)
  }
  if (!response.body) throw new ChatError("missing_body", false)
  let parsed
  try {
    parsed = await readJson(response.body, 1_048_576) as {
      choices?: { message?: { content?: unknown } }[]
    } | null
  } catch (error) {
    if (signal.aborted) throw new ChatError("timeout", true)
    if (error instanceof BodyLimit) throw new ChatError("response_too_large", false)
    if (error instanceof SyntaxError) throw new ChatError("invalid_json", false)
    throw new ChatError("incomplete_body", true)
  }
  const output = parsed?.choices?.[0]?.message?.content
  if (typeof output !== "string" || !output.isWellFormed() || !output.trim()) {
    throw new ChatError("invalid_completion", false)
  }
  return output
}
