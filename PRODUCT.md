# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
One person, the owner, uses it alone on their iPhone as a home-screen web app. There is no sign-up and there are no other users. They open it many times a day for quick checks, usually standing up, one-handed and in passing, between purchases or right after a bank SMS.

## Product Purpose
A personal spending tracker for a monthly allowance (the `Allowance` account, currently 70 OMR) alongside a `Main` account. The two jobs it is opened for:
1. **See what's left**: how much of this month's allowance remains and what that means per day.
2. **Track paybacks**: match a purchase someone will pay back (`owed`) with the transfer that later pays it back, so settled pairs stop counting as spending.

Success means one glance tells the owner whether they're on track, and money they're owed never gets lost or double-counted.

## Positioning
The app fills itself from the owner's own bank SMS messages through an iPhone Shortcut, keeps everything in their own Google Sheet, and understands paybacks: a purchase and the transfer that repays it cancel out. A generic budgeting app can't connect to their bank's SMS, and it doesn't model "I paid, a friend paid me back".

## Operating Context
- Bank SMS → iPhone Shortcut → Apps Script → Google Sheet "Expense Tracker" (Log, Income, Budgets, Accounts, Rules, Settings, Dashboard tabs). Purchases arrive automatically; some need a category assigned by hand.
- A push notification ("Needs a category") opens the app on `#todo`. The bank-SMS Shortcut can also attach the phone's location to the purchase.
- Used offline at times: last data is cached, and adds are queued until the connection returns.
- Currency OMR with 3 decimals; time zone Asia/Muscat; English UI.

## Capabilities and Constraints
- Single `index.html` (HTML + CSS + JS, no build step) on GitHub Pages, plus `sw.js` for offline use and push. Data goes through the "spending" Apps Script Web app (`apps-script/Code.gs`); push alerts come from a separate Netlify project (`push/`).
- Today the Google Sheet is the only data store. That is a current fact, not a commitment the owner made binding.
- Features: balance and month view, account cards (Allowance, Main), spending chart (week/month/3 months/year), month overview, category cards, transactions (All/Spendings/Incomes), search, "needs a category" banner and filter, payback suggestions and settling, location on purchases, offline queue, push notifications.
- No `alert`/`confirm`/`prompt`: use bottom sheets and two-tap confirmations. Escape every Sheet value before it goes into HTML.
- Terminology: "allowance", "Main", "paid back"/"settled", "owed", "needs a category", "transfer in".

## Brand Commitments
- Dark only. The owner made the dark look with the purple accent binding: no light theme or theme switch.
- App name "Spending". The app icon shows stacked Allowance + Main cards (`icons/icon.svg`, `icons/favicon.svg`).

## Evidence on Hand
- Real data lives in the owner's Google Sheet; it's personal and must never be committed or used as public demo content.
- No testimonials, other users or marketing material exist, and none are needed.

## Product Principles
1. **One glance answers "how am I doing this month?"** What's left and the per-day pace come before everything else.
2. **Paybacks are first-class.** Owed money and its repayment should be easy to link and impossible to lose track of.
3. **Automatic first, manual only where needed.** SMS does the logging; the owner's taps go to categories and paybacks.
4. **Fast and trustworthy on a phone.** It opens instantly from the home screen, works offline, and never shows numbers that silently disagree with the Sheet's rules.
