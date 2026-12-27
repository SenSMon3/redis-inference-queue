import { writeFile } from "node:fs/promises"
import { scenario } from "./scenario.ts"

const result = await scenario()
const json = JSON.stringify(result, null, 2)
if (process.argv.includes("--write")) {
  await writeFile(new URL("../docs/trace.js", import.meta.url), "window.QUEUE_TRACE = " + json + "\n")
}
console.log(json)
