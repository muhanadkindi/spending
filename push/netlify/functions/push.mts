// Called by the app (on GitHub Pages) to turn notifications on or off for this phone.
// Body (text/plain JSON, so the browser sends no preflight): { k, action, sub, url }
// action: "subscribe" (save + test push), "subscribe-quiet" (save only), "unsubscribe", "test"
import type { Config } from "@netlify/functions"
import { APP_ORIGIN, APP_URL, subsStore, stateStore, send, hash, validWebApp } from "../../lib/shared.mts"

const cors = { "Access-Control-Allow-Origin": APP_ORIGIN, "Vary": "Origin" }
const out = (o: object, status = 200) => Response.json(o, { status, headers: cors })

export default async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type" } })
  }
  if (req.method !== "POST") return out({ ok: false, error: "POST only" }, 405)

  let d: any
  try { d = JSON.parse(await req.text()) } catch { return out({ ok: false, error: "Bad request" }, 400) }
  const key = Netlify.env.get("APP_KEY")
  if (!key || !d || d.k !== key) return out({ ok: false, error: "Unauthorized" }, 401)

  // status for troubleshooting: how many phones are saved and whether the Sheet link is known
  if (d.action === "status") {
    const { blobs } = await subsStore().list()
    const st = stateStore()
    const web = await st.get("webapp", { type: "json" })
    const seen = await st.get("seen", { type: "json" })
    return out({ ok: true, phones: blobs.length, webapp: !!(web && web.url), seen: Array.isArray(seen) ? seen.length : null })
  }

  const sub = d.sub
  if (!sub || typeof sub.endpoint !== "string" || !/^https:\/\//.test(sub.endpoint) || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
    return out({ ok: false, error: "Missing subscription" }, 400)
  }
  const id = await hash(sub.endpoint)
  const subs = subsStore()

  if (d.action === "unsubscribe") {
    await subs.delete(id)
    return out({ ok: true })
  }
  if (d.action === "subscribe" || d.action === "subscribe-quiet") {
    await subs.setJSON(id, { sub, at: new Date().toISOString(), ua: String(req.headers.get("user-agent") || "").slice(0, 160) })
    // The app sends its Web app link so the 5-minute check knows where to read the Sheet.
    const url = validWebApp(d.url)
    if (url) await stateStore().setJSON("webapp", { url })
  }
  if (d.action === "subscribe-quiet") return out({ ok: true })
  if (d.action === "subscribe" || d.action === "test") {
    const r = await send(sub, { title: "Notifications on", body: "You’ll get a push here when a purchase needs a category.", url: APP_URL, tag: "hello" })
    if (r === "gone") { await subs.delete(id); return out({ ok: false, error: "This phone’s subscription has expired. Turn notifications off and on again." }) }
    if (r === "error") return out({ ok: false, error: "Saved, but Apple’s push service didn’t take the test message. Try again in a minute." })
    return out({ ok: true })
  }
  return out({ ok: false, error: "Unknown action" }, 400)
}

export const config: Config = { path: "/api/push" }
