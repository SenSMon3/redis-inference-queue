import { modelDouble } from "./mock-server.ts"

const server = await modelDouble(Number(process.env.MOCK_PORT ?? 18313))
console.log(`Local chat double listening at ${server.base}`)
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, server.close)
