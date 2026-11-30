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
API functions: `apiGet(k, ranges[])` (display values, trailing blank rows trimmed), `apiPut(k, range, values)`, `apiAdd(k, range, values)` (appendRow), `apiClear(k, ranges[])`, `apiDeleteRow(k, sheet, row)`. Strings like `YYYY-MM-DD HH:MM:SS` become real dates (Asia/Muscat).

## Google Sheet "Expense Tracker"
ID `1zH7kfHWunkIZUnNV8imqYaBR3KNLhMzzhkR3pUxWe5o`, timezone Asia/Muscat, currency OMR (3 decimals).
- **Log** — A Date · B Amount · C Merchant · D Category · E Source (`sms`/`app`) · F Account (blank = first account with a monthly amount)
- **Income** — A Date · B Amount · C From · D Source · E Account (blank = first account without a monthly amount)
- **Budgets** — A Category · B Monthly budget · C Icon key
- **Accounts** — A Name · B Icon key · C Monthly amount (currently `Allowance` 70, `Main` blank)
- **Rules** — A keyword · B category (merchant → category learning; app adds a rule when an SMS row's category changes)
- **Settings** — B1 monthly allowance (kept in sync with the Allowance account), B2/B3 month bounds
- **Dashboard** — formulas only
Dates come back from `apiGet` as display strings (e.g. `04 Nov 2026  14:37` or `11/1/2026 12:42:07`); `parseDT` handles several formats — keep it tolerant.

## Design
Pixel / 8-bit: square corners everywhere (no border-radius), 3px outlines, hard offset shadows, pixel fonts (Silkscreen for headings/labels/big numbers via `--px`, Pixelify Sans for body), faint pixel-grid background, segmented progress bars, `steps()` transitions, square-cap icon strokes. Dark-mode switch (`localStorage` `sp-theme`). The pixel overrides live in the `/* ---- pixel style ---- */` block at the end of the `<style>`.
Palette: French Puce `#540B0E` (ink), Auburn `#9E2A2B` (over budget / danger), Hunyadi Yellow `#E09F3E` (highlights, FAB), Police Blue `#335C67` (primary), Vanilla `#FFF3B0` (paper).
No `alert/confirm/prompt` — use the bottom sheet and two-tap confirmations. Escape all Sheet values (`esc`) before inserting into HTML.

## "Needs a category" notifications
- A Log row needs a category when Source isn't `app` and Category is blank or `Other`.
- `apps-script/Code.gs`: `setupNotifications()` (run once from the editor) installs a 5-minute trigger for `checkUncategorised`, which pushes new rows to ntfy.sh topic `NTFY_TOPIC` (keep the real topic out of the repo, like `APP_KEY`). Already-notified rows are remembered in Script Properties `uncatSeen` (date|amount|merchant).
- Tapping a push opens `index.html#todo`, which filters Transactions to rows that need a category. The app also shows a red "needs a category" banner under the hero.

## Changing things
- Front-end change: edit `index.html`, commit, push to `main` → GitHub Pages updates in ~1 min. No redeploy.
- Script change: edit `apps-script/Code.gs`, paste into the Apps Script editor (keep the real key), then Deploy → Manage deployments → ✏️ → New version (keeps the same URL).
- Test locally: serve the folder and open `index.html?web`, or mock `fetch` to the script URL.
