// Every 5 minutes: read the Log through the Spending Web app and push new purchases that need a category.
// The first run only remembers what is already there, so old purchases don't arrive as a flood.
import type { Config } from "@netlify/functions"
import { subsStore, stateStore, sendAll, needsCategory, rowId, messageFor } from "../../lib/shared.mts"

export default async () => {
  const key = Netlify.env.get("APP_KEY")
  const state = stateStore()
  const cfg = await state.get("webapp", { type: "json" })
  if (!key || !cfg || !cfg.url) return console.log("not set up yet")
  const { blobs } = await subsStore().list()
  if (!blobs.length) return console.log("no phones subscribed")

  const r = await fetch(cfg.url, {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ k: key, fn: "apiGet", args: [["Log!A2:E3000"]] }),
  })
  let j: any
  try { j = await r.json() } catch { return console.log("Web app did not answer with JSON", r.status) }
  if (!j || !j.ok || !Array.isArray(j.result) || !Array.isArray(j.result[0])) return console.log("Web app error", j && j.error)

  const rows: string[][] = j.result[0]
  const prev = await state.get("seen", { type: "json" })
  const seen: string[] = Array.isArray(prev) ? prev : []
  const known = new Set(seen)
  const fresh = rows.filter(row => needsCategory(row) && !known.has(rowId(row)))
  fresh.forEach(row => seen.push(rowId(row)))

  if (!prev) {
    await state.setJSON("seen", seen.slice(-1000))
    return console.log("first run: remembered", fresh.length, "rows")
  }
  if (!fresh.length) return
  const n = await sendAll(messageFor(fresh))
  console.log("pushed", fresh.length, "rows to", n, "phones")
  if (!n) return // nothing delivered: try the same rows again next time
  await state.setJSON("seen", seen.slice(-1000))
}

export const config: Config = { schedule: "*/5 * * * *" }
