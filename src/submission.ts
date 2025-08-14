import { createHash } from "node:crypto"

export class InvalidSubmission extends Error {}

export interface Submission {
  key: string
  fingerprint: string
  prompts: string[]
}

export function submission(kind: "jobs" | "batches", key: string | undefined, body: unknown): Submission {
  if (!key || !/^[a-zA-Z0-9._:-]{1,128}$/.test(key)) {
    throw new InvalidSubmission("Expected a 1–128 character Idempotency-Key using A-Z, a-z, 0-9 or ._:-")
  }
  const field = kind === "jobs" ? "prompt" : "prompts"
  if (typeof body !== "object" || !body || Object.keys(body).length !== 1 || !Object.hasOwn(body, field)) {
    throw new InvalidSubmission(`Expected an object containing only ${field}`)
  }
  const value = (body as Record<string, unknown>)[field]
  const prompts: unknown = kind === "jobs" ? [value] : value
  if (!Array.isArray(prompts) || prompts.length === 0 || prompts.length > 32) {
    throw new InvalidSubmission("Expected 1 to 32 prompts")
  }
  for (const text of prompts) {
    if (typeof text !== "string" || !text.trim() || Buffer.byteLength(text) > 8192 || !text.isWellFormed()) {
      throw new InvalidSubmission("Each prompt must be nonblank UTF-8 text of at most 8192 bytes")
    }
  }
  const fingerprint = createHash("sha256").update(JSON.stringify([kind, prompts])).digest("hex")
  return { key, prompts, fingerprint }
}
