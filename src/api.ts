import { settings } from "./config.ts"
import { api } from "./http.ts"
import { connect } from "./store.ts"

const config = settings()
const store = await connect(config)
const server = api(store)
server.on("close", store.close)
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => server.close())
}
server.listen(config.port, "127.0.0.1", () => {
  console.log(`Job API listening at http://127.0.0.1:${config.port}`)
})
