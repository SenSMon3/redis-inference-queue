export class BodyLimit extends Error {}

export async function readJson(stream: AsyncIterable<Uint8Array>, limit: number): Promise<unknown> {
  const chunks: Uint8Array[] = []
  let bytes = 0
  for await (const chunk of stream) {
    bytes += chunk.byteLength
    if (bytes > limit) throw new BodyLimit()
    chunks.push(chunk)
  }
  const text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, bytes))
  return JSON.parse(text)
}
