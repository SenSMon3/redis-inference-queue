import { existsSync } from "node:fs"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import { scenario } from "./scenario.ts"

const result = await scenario()
const json = JSON.stringify(result, null, 2)
if (process.argv.includes("--write")) {
  const docs = new URL("../docs/", import.meta.url)
  await mkdir(docs, { recursive: true })
  await writeFile(new URL("trace.js", docs), "window.QUEUE_TRACE = " + json + "\n")
  const index = new URL("index.html", docs)
  if (existsSync(index)) {
    const template = await readFile(index, "utf8")
    const player = template
      .replace(/<main id="instructions"[\s\S]*?<template id="player">/, "")
      .replace("</template>", "")
      .replace("<!-- playback -->", '<script defer src="trace.js"></script>\n  <script defer src="replay.js"></script>')
    await writeFile(new URL("replay.html", docs), player)
  }
}
console.log(json)
