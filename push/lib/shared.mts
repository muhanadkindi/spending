// Shared by the push functions: Web Push sending, the "needs a category" rule, small helpers.
import { getStore } from "@netlify/blobs"
import webpush from "web-push"

export const APP_ORIGIN = "https://muhanadkindi.github.io"
export const APP_URL = APP_ORIGIN + "/spending/"

export const subsStore = () => getStore({ name: "subs", consistency: "strong" })
export const stateStore = () => getStore({ name: "state", consistency: "strong" })

let ready = false
function setup() {
  if (ready) return
  const pub = Netlify.env.get("VAPID_PUBLIC_KEY")
  const priv = Netlify.env.get("VAPID_PRIVATE_KEY")
  if (!pub || !priv) throw new Error("VAPID keys are not set")
  webpush.setVapidDetails(APP_URL, pub, priv)
  ready = true
}

export type Push = { title: string; body: string; url?: string; tag?: string }

// Returns "ok", "gone" (the phone dropped this subscription; delete it) or "error".
export async function send(sub: webpush.PushSubscription, msg: Push): Promise<"ok" | "gone" | "error"> {
  setup()
  try {
    await webpush.sendNotification(sub, JSON.stringify(msg), { TTL: 86400, urgency: "normal" })
    return "ok"
  } catch (e: any) {
    const code = e && e.statusCode
    if (code === 404 || code === 410) return "gone"
    console.log("push failed", code, e && (e.body || e.message))
    return "error"
  }
}

// Send to every saved phone; drop the ones that are gone. Returns how many got it.
export async function sendAll(msg: Push): Promise<number> {
  const store = subsStore()
  const { blobs } = await store.list()
  let n = 0
  for (const b of blobs) {
    const rec = await store.get(b.key, { type: "json" })
    if (!rec || !rec.sub) continue
    const r = await send(rec.sub, msg)
    if (r === "ok") n++
    if (r === "gone") await store.delete(b.key)
  }
  return n
}

export async function hash(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))
  return Array.from(new Uint8Array(d)).slice(0, 16).map(x => x.toString(16).padStart(2, "0")).join("")
}

// The app's Web app link: https://script.google.com/macros/s/<id>/exec
export function validWebApp(u: unknown): string | null {
  try {
    const x = new URL(String(u))
    if (x.protocol !== "https:" || x.hostname !== "script.google.com" || !/^\/macros\/s\/[\w-]+\/exec$/.test(x.pathname)) return null
    return x.origin + x.pathname
  } catch { return null }
}

// Same rule as the app and Code.gs: a Log row needs a category when it didn't come from the app
// and its category is blank or "Other". Rows are Log A:E display values.
export function needsCategory(r: string[]): boolean {
  const cat = String(r[3] || "").trim()
  return !!r[0] && r[1] !== "" && r[1] !== undefined && String(r[4] || "").trim() !== "app" && (!cat || cat === "Other")
}
export const rowId = (r: string[]) => r[0] + "|" + r[1] + "|" + r[2]

export function messageFor(fresh: string[][]): Push {
  if (fresh.length === 1) {
    const r = fresh[0]
    return { title: "Needs a category", body: r[1] + " OMR · " + (r[2] || "Unknown merchant"), url: APP_URL + "#todo" }
  }
  return {
    title: fresh.length + " purchases need a category",
    body: fresh.slice(0, 4).map(r => r[1] + " · " + (r[2] || "?")).join("\n") + (fresh.length > 4 ? "\n…" : ""),
    url: APP_URL + "#todo",
  }
}
