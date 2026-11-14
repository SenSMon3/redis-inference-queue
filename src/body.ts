export class BodyLimit extends Error {}

export async function readJson(stream: AsyncIterable<Uint8Array>, limit: number): Promise<unknown> {
  const chunks: Uint8Array[] = []
  let bytes = 0
  for await (const chunk of stream) {
    bytes += chunk.byteLength
    if (bytes > limit) throw new BodyLimit()
    chunks.push(chunk)
  }
  const payload = Buffer.concat(chunks, bytes)
  let text: string
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(payload)
  } catch {
    // The stream ended normally. Retrying cannot repair a malformed JSON encoding.
    throw new SyntaxError("Expected UTF-8")
  }
  return JSON.parse(text)
}
