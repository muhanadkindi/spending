# Spending — personal expense tracker

A single-page, mobile-first web app (installed to the iPhone home screen) for tracking spending against a monthly allowance. All data lives in a Google Sheet; this repo is only the front end plus the Apps Script that talks to the Sheet.

## How it fits together

```
Bank SMS → iPhone Shortcut → "Expense Tracker" Apps Script (doPost, bound to the Sheet) → Log tab
                                                                                     ↑
GitHub Pages (index.html) ──fetch POST {k, fn, args}──→ "spending" Apps Script (apps-script/Code.gs) ──→ Sheet
```

- **index.html** — the whole app (HTML + CSS + JS in one file, no build step). Served by GitHub Pages at https://muhanadkindi.github.io/spending/
- **apps-script/Code.gs** — standalone Apps Script project "spending", deployed as a Web app (Execute as: Me, Access: Anyone). `doPost` is a small JSON API; `doGet` serves an older copy of the page from Drive (`Spending App (page).html`, newest copy by name).
- The SMS-parsing script (`doPost` that logs bank messages, `onEdit` rule learning, income parsing) is a *separate* Apps Script bound to the Sheet and is not in this repo.

## Secrets — never commit
- The API key (`APP_KEY` in Code.gs, `?k=` in the Web app link). The repo copy uses `PUT-YOUR-KEY-HERE`.
- The app stores the Web app URL + key in `localStorage` (`sp-cfg`) after the one-time Connect screen.

## Data modes in index.html
`index.html` picks its data layer at runtime:
- `WEB` (on *.github.io, or `?web` in the URL): `fetch` POST to the Apps Script Web app — body `{k, fn, args}`, `Content-Type: text/plain` (avoids CORS preflight).
- `GAS` (served by Apps Script `doGet`): `google.script.run`.
- otherwise: Claude artifact mode via `claude.use("mcp")` and the Google Sheets connector.
API functions: `apiGet(k, ranges[])` (display values, trailing blank rows trimmed), `apiPut(k, range, values)`, `apiAdd(k, range, values)` (appendRow), `apiClear(k, ranges[])`, `apiDeleteRow(k, sheet, row)`, `apiBatch(k, ops[])` (a whole save in one call: `check` ops run first and abort everything if the row changed, then `put`/`add`/`clear`/`del`/`rule` in order, under a script lock). Strings like `YYYY-MM-DD HH:MM:SS` become real dates (Asia/Muscat).

## Google Sheet "Expense Tracker"
ID `1zH7kfHWunkIZUnNV8imqYaBR3KNLhMzzhkR3pUxWe5o`, timezone Asia/Muscat, currency OMR (3 decimals).
- **Log** — A Date · B Amount · C Merchant · D Category · E Source (`sms`/`app`) · F Account (blank = first account with a monthly amount) · G Pay-back link (`S:<id>` = settled with the Income row holding the same token, `owed` = someone will pay it back) · H Location (`lat,lon`) · I Note (free text, searchable; split rows say `Split from <total>`)
- **Income** — A Date · B Amount · C From · D Source · E Account (blank = first account without a monthly amount) · F Pay-back link (`S:<id>` = pays back that Log row, `no` = not a payback)
- **Budgets** — A Category · B Monthly budget · C Icon key
- **Accounts** — A Name · B Icon key · C Monthly amount (currently `Allowance` 70, `Main` blank) · D Card last 4 digits · E Card expiry (kept in the Sheet; no longer shown or edited in the app)
- **Transfers** — a Budgets category (icon `transfer`) for money sent to people; the rule `transfer to → Transfers` files bank-SMS "Transfer to …" rows. Money people send you (every Income row except deposits/salary/cash, `transferIn`) shows as Transfers too: tapping the Transfers card lists both ways (All / Sent / Received) and the card shows "+x received". Transfers still count as spending.
- **Names** — A name key (lowercase cleaned bank name, or the app merchant) · B display name. The app shows `cleanName()` of bank merchants (drops PO BOX, city, OMAN, LLC…, title-cases); Rename in a transaction's sheet writes here and renames every row with that key. Merchant in Log is never changed.
- **Rules** — A keyword · B category (merchant → category learning; app adds a rule when an SMS row's category changes)
- **Settings** — B1 monthly allowance (kept in sync with the Allowance account), B2/B3 month bounds
- **Dashboard** — formulas only
Dates come back from `apiGet` as display strings (e.g. `04 Nov 2026  14:37` or `11/1/2026 12:42:07`); `parseDT` handles several formats — keep it tolerant.

## Design
Dark fintech look: near-black background with a purple glow and faint curved lines (`#bg`, drawn by `bgLines()`), Space Grotesk, moderately rounded corners (`--r` 16px cards, `--rb` 12px buttons — not pills), faded decimals on big amounts (`money()`). Dark only (no theme switch).
- Accent purple `--acc #B987FF` / `--acc2 #8B5CF6`; income `--good`; `--bad` red only for money danger (overspending); `--warn` amber for chores waiting (needs a category, not synced, offline). Over-budget category cards get a white "x over" flag and sort first.
- Category colours: `CAT_COLORS` in Budgets order (`catColor`), checked for colour-blind separation on the dark surface; Other/Uncategorised are grey. Transactions use their category colour for the icon tile and dot.
- Accounts are slim cards (`.acard`: name, amount left/spent, edit; colour from `ACCT_COLORS`); tapping one picks the account in view and scrolls it into view. "All accounts" only adds up spending (no allowance maths across accounts) and lists each allowance's left.
- Contrast floor: text ≥4.5:1 (`--dim` is #827F8C); dark text (#1A0F2E) on purple buttons; category cards are deep enough for white text. One segmented control style (`.seg`); tap targets ≥44pt.
- Sections: header (menu / search / bell with needs-category count), balance + month with "x a day for the next n days" (red run-out date when the pace overspends), needs-category banner, cards, pay-back suggestion, Spending chart (month view of an allowance account = spending so far vs a dashed on-track line; week/3 months/year = per period; tap to read a value), 4 overview tiles (Spent vs the same days last month, Received, Today vs what's left per day, Owed to you; the pace is only said under the balance and in the chart), category cards with % and a vertical bar, transactions (All / Spent / Received · month / All time). Search shows only the search box and its results. In a card's view, transfers in show if they landed on that card, pay back one of its purchases, or could (`incShown`).

## Paid back (settle)
One word in the UI: "paid back" (never settle/unsettle). An expense and a transfer-in cancel out: settled expenses count only `amount − payback` (`t.net`), settled income counts only any excess (`i.net`). `suggestions()` asks about recent transfers that are within 20% (or 0.300) of an unsettled purchase from the 60 days before; tapping a transaction or income also lists candidates. Paid back is always pick-then-Save: in a purchase's sheet the "Someone will pay me back" switch and the picked transfer, in a transfer's sheet the picked purchase. "This transfer isn't a payback" is a text action (Income F `no`), not a switch. A transfer shown in an account's view that landed elsewhere says "In <account> · not counted here". On the suggestion card, "No, show another"/"Not this one" only skips on this phone (`localStorage` `sp-sugskip`); "This transfer isn't a payback" writes Income F `no`. The Sheet's own Dashboard formulas don't know about settlement.
No `alert/confirm/prompt` — use the bottom sheet and two-tap confirmations (`armed()`, resets after 3 s). Every write goes through `guard()`: one at a time (`BUSY`); inside it `commit()` collects every `verifyRow`/`putV`/`addV`/`clrV`/`delRow`/`ruleV` and sends them as ONE `apiBatch` call (each Apps Script call costs 1–3 s; a save used to make 4–5). Never `await` a real read inside a guarded function — use loaded state (`S.rules` for Rules). If the deployed script has no `apiBatch` ("Unknown call"), `sendOps` falls back to one call per write (`NOBATCH`). Edits, deletes and quick categories pass `local` to `guard`: the screen changes and the sheet closes at once, the save runs behind, and a failure puts the screen back with a "Try again" toast; other writes keep the button's "Saving…" and errors stay in the open sheet (`sheetErr`). After a save the Sheet reloads in the background (`load()` is not awaited; Undo waits for it). Reversible changes (paid back, delete, not-a-payback, quick category, removals) get an Undo toast. A dismissed add sheet keeps a draft (`S.draft`). Escape all Sheet values (`esc`) before inserting into HTML.

## Everyday features
- **Split**: "Split this purchase" in a purchase's sheet keeps your share on the row (B) and appends the rest as a new Log row (Source `app`, same date/merchant/category/account, G `owed` if the switch is on, I `Split from <total>`). Undo deletes that row and restores B.
- **Bills to come** (`billsDue()`, current month only): a merchant (by name key) whose latest charge last month was category Bills, or that charged once in each of the two months before with a similar amount (±max(0.5, 15%)). It drops off once this month has a similar charge. The per-day amount under the balance and in the Today tile is (left − bills to come) ÷ days left; tapping the line lists them. The widget's `compute()` mirrors this.
- **Pull to refresh**: pull down at the top (no sheet open) past 90px → `load()`.
- **Hide amounts**: menu switch (`localStorage` `sp-hide`) blurs every `.num` in the app; tapping the balance shows them for 10 s (`body.peek`).

## "Needs a category" notifications
- A Log row needs a category when Source isn't `app` and Category is blank or `Other`.
- `apps-script/Code.gs`: `setupNotifications()` (run once from the editor) installs a 5-minute trigger for `checkUncategorised`, which pushes new rows to ntfy.sh topic `NTFY_TOPIC` (keep the real topic out of the repo, like `APP_KEY`). Already-notified rows are remembered in Script Properties `uncatSeen` (date|amount|merchant).
- Tapping a push opens `index.html#todo`, which filters Transactions to rows that need a category. The app also shows a red "needs a category" banner under the hero (count across all accounts); in the `#todo` view each row gets 4 one-tap categories (`quickCats`, learns the rule like an edit; `learn()` returns an undo, so Undo also forgets the rule and un-files the rows it moved).

## Push notifications from the app (Netlify)
- `push/` is a separate Netlify project, **spending-push-6e7f** (https://spending-push-6e7f.netlify.app), deployed with the Netlify MCP `deploy-site` command from inside `push/`. It is not built by GitHub Pages.
- `push/netlify/functions/push.mts` (`POST /api/push`, text/plain JSON `{k, action, sub, url}`): the app's menu switch "Notifications" saves this phone's Web Push subscription (Netlify Blobs store `subs`) and the app's Web app link (store `state`, key `webapp`); `subscribe` also sends a test push. `k` must equal the `APP_KEY` env var.
- `push/netlify/functions/check.mts` runs every 5 minutes: reads `Log!A2:E3000` through the Web app (`apiGet`), applies the same "needs a category" rule, pushes new rows to every saved phone (drops ones that answer 404/410), remembers sent rows in `state/seen`. Its first run only remembers the backlog.
- Netlify env vars: `APP_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (private key only there, never in the repo). The public key is also `VAPID_PUB` in index.html; change both together.
- `sw.js` shows the push and, on tap, focuses the app (posts `{todo:true}`) or opens `./#todo`. iOS needs 16.4+ and the app opened from the home screen.
- The older ntfy route (`checkUncategorised` trigger in Code.gs) still works; once app pushes are on, delete that trigger so alerts don't come twice.

## Location
- Log H holds `lat,lon` (`parseLoc` reads it). Purchases added in the app save the phone's location (fetched when the add sheet opens; menu switch "Save location with purchases", `localStorage` `sp-loc`). A transaction's sheet shows it with an "Open in Google Maps" link (tries the app's `comgooglemaps://` scheme, falls back to the Google Maps web link after 1.5 s), or offers "Use where I am".
- Bank-SMS purchases: after the Shortcut logs the SMS, it calls the "spending" Web app with `{k, fn:'apiLocate', args:[lat, lon]}`. `apiLocate` in Code.gs fills H on the newest Log row that has none, if that row is from the last 30 minutes.

## Icon and widget
- App icon (stacked Allowance + Main cards): sources `icons/icon.svg` (full-bleed; iOS rounds it) and `icons/favicon.svg` (simplified for small sizes). The PNGs (`apple-touch-icon.png` 180, `icon-192.png`, `icon-512.png`, `favicon.png` 64) are rendered from them. iOS only picks up a new icon when the app is removed from the home screen and added again.
- `widget/Spending.js` is a Scriptable home-screen widget: ring of allowance used, left, per-day, today, needs-category count. It calls the Web app's `apiGet` itself (link + key stored in Scriptable's Keychain, never in the file) and mirrors the app's rules (allowance account, blank account, settled pairs). Keep its `compute()` in step with the app when those rules change.

## Offline
- `sw.js` (service worker) caches the app files so the home-screen app opens without internet; app files are network-first, so pushes to `main` still arrive. Bump `CACHE` in `sw.js` if you add files to `SHELL`.
- `index.html` keeps the last loaded Sheet data in `localStorage` `sp-data` and shows it at start and while offline (amber "Offline" bar). It reloads on the `online` event, on returning to the app, and every 20 s while offline.
- Every new purchase added in the app goes into `localStorage` `sp-queue` and shows at once; `flushQueue()` sends it right away (tag "Saving…"), or after the next successful load when offline (tag "Not synced"). Only a retry (`tries` > 0) skips a row that already matches one in the Sheet, so two identical purchases in a row are both kept. Other edits need a connection.
- The bank-SMS Shortcut is separate: if the phone is offline when an SMS arrives, or off (automations don't run before the first unlock), that purchase isn't logged. The recommended Shortcut setup saves each SMS to iCloud Drive `Shortcuts/Spending queue/` first ("Log bank SMS") and a second Shortcut ("Send bank queue") sends and deletes them, re-run on Wi‑Fi/charger/time-of-day automations. The add sheet's "Missed a bank SMS?" link opens `shortcuts://run-shortcut?name=Log%20bank%20SMS&input=clipboard` (`SMS_SHORTCUT`) for a message copied from Messages.

## Changing things
- Front-end change: edit `index.html`, commit, push to `main` → GitHub Pages updates in ~1 min. No redeploy.
- Script change: edit `apps-script/Code.gs`, paste into the Apps Script editor (keep the real key), then Deploy → Manage deployments → ✏️ → New version (keeps the same URL).
- Test locally: serve the folder and open `index.html?web`, or mock `fetch` to the script URL.
