// Spending — home-screen widget for the Scriptable app (https://scriptable.app).
// Shows how much of the monthly allowance is left as a ring, read live from the Sheet
// through the same "spending" Web app the home-screen app uses.
//
// Setup: paste this whole file into a new Scriptable script named "Spending", run it once
// in the app and paste your Web app link (the one ending in /exec?k=…). The link is kept in
// Scriptable's Keychain on your phone, never in this file. Then add a Scriptable widget to the
// home screen, long-press it → Edit Widget → Script: Spending.
// To change the link later, run the script in the app and choose "Change link".

const APP_URL = 'https://muhanadkindi.github.io/spending/';
const KEY = 'spending-webapp-link';
const CACHE_FILE = 'spending-widget-cache.json';
const C = {
  bg1: '#1E1430', bg2: '#0E0D11', ink: '#F4F2F7', mute: '#8E8B98',
  ring: '#B987FF', track: '#2A2633', over: '#F2727A', gold: '#E8B25C'
};

// ---------- link ----------
function parseLink(v) {
  const m = String(v || '').trim().match(/^(https:\/\/script\.google(?:usercontent)?\.com\/[^?#\s]*\/exec)\?(?:.*&)?k=([^&#\s]+)/);
  return m ? { url: m[1], key: decodeURIComponent(m[2]) } : null;
}
async function askLink(msg) {
  const a = new Alert();
  a.title = 'Spending widget';
  a.message = msg || 'Paste your Web app link — the one ending in /exec?k=…';
  a.addTextField('https://script.google.com/macros/s/…/exec?k=…', '');
  a.addAction('Save');
  a.addCancelAction('Cancel');
  if (await a.presentAlert() === -1) return null;
  const cfg = parseLink(a.textFieldValue(0));
  if (!cfg) return askLink('That doesn’t look like a Web app link with ?k= on the end. Try again.');
  Keychain.set(KEY, JSON.stringify(cfg));
  return cfg;
}
function savedLink() {
  try { return Keychain.contains(KEY) ? JSON.parse(Keychain.get(KEY)) : null; } catch (e) { return null; }
}

// ---------- data ----------
async function fetchSheet(cfg) {
  const req = new Request(cfg.url);
  req.method = 'POST';
  req.headers = { 'Content-Type': 'text/plain;charset=utf-8' };
  req.body = JSON.stringify({ k: cfg.key, fn: 'apiGet', args: [['Log!A2:H3000', 'Income!A2:F1500', 'Accounts!A2:C40']] });
  req.timeoutInterval = 20;
  const j = await req.loadJSON();
  if (!j || !j.ok) throw new Error((j && j.error) || 'Script error');
  return j.result;
}
const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isNaN(n) ? 0 : n; };
const MON = { jan:1, feb:2, mar:3, apr:4, may:5, jun:6, jul:7, aug:8, sep:9, oct:10, nov:11, dec:12 };
// Same date formats the app reads: 2026-11-03 21:54 · 11/27/2026 11:54:13 · 04 Nov 2026  14:37
function ym(v) {
  v = String(v || '').trim(); let m;
  if ((m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return [+m[1], +m[2], +m[3]];
  if ((m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/))) return [+m[3], +m[1], +m[2]];
  if ((m = v.match(/^(\d{1,2})[\s\-\/]+([A-Za-z]{3})[A-Za-z]*[\s\-\/,]+(\d{4})/)) && MON[m[2].toLowerCase()]) return [+m[3], MON[m[2].toLowerCase()], +m[1]];
  if ((m = v.match(/^([A-Za-z]{3})[A-Za-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/)) && MON[m[1].toLowerCase()]) return [+m[3], MON[m[1].toLowerCase()], +m[2]];
  return null;
}
// Same as cleanName in index.html: bank names → one name per merchant (used to spot monthly bills).
function cleanName(raw){
  let s = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const title = x => x.split(' ').map(w => /^[A-Z0-9&'.…\-]{2,4}$/.test(w) && !/[AEIOUY]/.test(w.replace(/[^A-Z]/g, '')) ? w
    : w.toLowerCase().replace(/(^|[\-'(])\p{L}/gu, c => c.toUpperCase())).join(' ');
  const t = s.match(/^transfer to (.*)$/i);
  if (t) return 'Transfer to ' + title(t[1].replace(/[X#]{3,}/g, '…'));
  if (/\.com\b/i.test(s)) return title(s.split(/[\s\/]/)[0].replace(/\.com$/i, ''));   // APPLE.COM/BILL ITUNES.COM IE → Apple
  const po = s.search(/\s(P\.?\s?O\.?)(\s|BOX|$)/i);
  if (po > 0) s = s.slice(0, po);                                     // … PO BOX 124 MUSC · … P O BOX 153 PCMUSC · … PO MUSC
  else if (/^[^a-z]+ [A-Z][a-z]{1,3}$/.test(s)) s = s.replace(/ [A-Z][a-z]{1,3}$/, '');   // "… SPC Ma", "… CO Amer"
  else if (/AL [A-Za-z]$/.test(s) && s.length > 6) s = s.replace(/\s?AL [A-Za-z]$/, '');   // city "AL M…" at the end
  else {
    const head = s.slice(0, -4), tail = s.slice(-4);
    if (/^[A-Za-z]{4}$/.test(tail) && head.length >= 23 && !/\s$/.test(head)) {   // 23-char name glued to a 4-letter city: last word may be cut
      s = head; const w = s.split(' '); if (w.length > 2 && w[w.length - 1].length < 6) s = w.slice(0, -1).join(' ');
    } else if (/^[A-Za-z]{4}$/.test(tail) && /\s$/.test(head) && /\S\s\S/.test(head.trim())) s = head;
  }
  s = s.trim().replace(/(\s+(OMAN|OM))+$/i, '').replace(/[\s-]+\d+$/, '').replace(/\s+-\s*|\s*-\s+/g, ' ')
       .replace(/\s+(LLC|SPC|SAOG|SAOC|CO|EST|WLL)\.?$/i, '').replace(/\s+AL$/i, '').trim();
  return title(s) || String(raw);
}
// Mirrors the app: allowance account = first account with a monthly amount; blank account = that one;
// a purchase settled with a transfer-in (same S:<id> token in Log G and Income F) only counts amount − payback.
function compute(raw) {
  const [log, inc, acc] = raw.map(x => x || []);
  const accounts = acc.filter(r => r && r[0]).map(r => ({ name: String(r[0]).trim(), monthly: num(r[2]) }));
  const main = accounts.find(a => a.monthly > 0) || { name: 'Allowance', monthly: 0 };
  const back = {};
  inc.forEach(r => { const t = String((r && r[5]) || '').trim(); if (/^S:/.test(t) && !(t in back)) back[t] = num(r[1]); });
  const now = new Date(), Y = now.getFullYear(), M = now.getMonth() + 1, D = now.getDate();
  let spent = 0, today = 0, todo = 0, last = null;
  const byName = {}, cur = Y * 12 + M;
  log.forEach(r => {
    if (!r || !r[0] || r[1] === '' || r[1] == null) return;
    const cat = String(r[3] || '').trim(), src = String(r[4] || '').trim();
    if (src !== 'app' && (!cat || cat === 'Other')) todo++;
    const d = ym(r[0]); if (!d) return;
    const acct = String(r[5] || '').trim() || main.name;
    if (acct === main.name) { const k = (src === 'app' ? String(r[2] || '').trim() : cleanName(r[2])).toLowerCase();
      (byName[k] = byName[k] || []).push({ mk: d[0] * 12 + d[1], d: d[2], amount: num(r[1]), cat }); }
    if (acct !== main.name || d[0] !== Y || d[1] !== M) return;
    const tok = String(r[6] || '').trim();
    const net = Math.max(0, num(r[1]) - (/^S:/.test(tok) && tok in back ? back[tok] : 0));
    spent += net;
    if (d[2] === D) today += net;
    last = { merchant: String(r[2] || ''), amount: num(r[1]) };
  });
  // Bills to come, as billsDue() in the app: last month's Bills charge, or one similar charge in each of the
  // two months before; dropped once this month has a similar charge. Kept out of the per-day amount.
  const near = (a, b) => Math.abs(a - b) <= Math.max(0.5, b * 0.15);
  let due = 0;
  Object.values(byName).forEach(list => {
    const prev = list.filter(x => x.mk === cur - 1), prev2 = list.filter(x => x.mk === cur - 2);
    const lastB = prev.sort((a, b) => b.d - a.d)[0]; if (!lastB) return;
    const monthly = lastB.cat === 'Bills' || (prev.length === 1 && prev2.length === 1 && near(prev2[0].amount, lastB.amount));
    if (monthly && !list.some(x => x.mk === cur && near(x.amount, lastB.amount))) due += lastB.amount;
  });
  const dim = new Date(Y, M, 0).getDate();
  return { name: main.name, monthly: main.monthly, spent, left: main.monthly - spent, due, today, todo, last,
    daysLeft: dim - D + 1, month: now.toLocaleDateString('en-GB', { month: 'short' }), at: Date.now() };
}
const fm = FileManager.local();
const cachePath = fm.joinPath(fm.documentsDirectory(), CACHE_FILE);
function readCache() { try { return fm.fileExists(cachePath) ? JSON.parse(fm.readString(cachePath)) : null; } catch (e) { return null; } }
function writeCache(s) { try { fm.writeString(cachePath, JSON.stringify(s)); } catch (e) {} }

// ---------- drawing ----------
const f3 = n => Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
function ring(s, size, withText) {
  const ctx = new DrawContext();
  ctx.size = new Size(size, size); ctx.opaque = false; ctx.respectScreenScale = true;
  const lw = size * 0.11, r = size / 2 - lw / 2 - 1, cx = size / 2, cy = size / 2;
  const arc = (from, to, color) => {
    const p = new Path(), steps = Math.max(2, Math.ceil((to - from) * 90));
    for (let i = 0; i <= steps; i++) {
      const a = -Math.PI / 2 + 2 * Math.PI * (from + (to - from) * i / steps);
      const pt = new Point(cx + r * Math.cos(a), cy + r * Math.sin(a));
      i ? p.addLine(pt) : p.move(pt);
    }
    ctx.addPath(p); ctx.setStrokeColor(new Color(color)); ctx.setLineWidth(lw); ctx.strokePath();
    // round ends
    [from, to].forEach(t => { const a = -Math.PI / 2 + 2 * Math.PI * t; ctx.setFillColor(new Color(color));
      ctx.fillEllipse(new Rect(cx + r * Math.cos(a) - lw / 2, cy + r * Math.sin(a) - lw / 2, lw, lw)); });
  };
  const over = s.monthly > 0 && s.left < 0;
  const used = s.monthly > 0 ? Math.min(1, s.spent / s.monthly) : 0;
  arc(0, 0.9999, C.track);
  if (over) arc(0, 0.9999, C.over); else if (used > 0.004) arc(0, used, C.ring);
  if (withText) {
    const big = f3(s.monthly > 0 ? s.left : s.spent), cut = big.lastIndexOf('.');
    ctx.setTextAlignedCenter();
    ctx.setFont(Font.boldSystemFont(size * 0.17)); ctx.setTextColor(new Color(over ? C.over : C.ink));
    ctx.drawTextInRect(big.slice(0, cut), new Rect(0, cy - size * 0.17, size, size * 0.22));
    ctx.setFont(Font.mediumSystemFont(size * 0.075)); ctx.setTextColor(new Color(C.mute));
    ctx.drawTextInRect(big.slice(cut) + (s.monthly > 0 ? (over ? ' over' : ' left') : ' spent'), new Rect(0, cy + size * 0.05, size, size * 0.12));
  }
  return ctx.getImage();
}
function text(stack, str, font, color, lines) {
  const t = stack.addText(str); t.font = font; t.textColor = new Color(color); if (lines) t.lineLimit = lines; t.minimumScaleFactor = 0.7; return t;
}
function build(s, family, stale) {
  const w = new ListWidget();
  const g = new LinearGradient(); g.colors = [new Color(C.bg1), new Color(C.bg2)]; g.locations = [0, 1];
  w.backgroundGradient = g; w.url = APP_URL; w.refreshAfterDate = new Date(Date.now() + 15 * 60000);
  if (!s) { text(w, 'Spending', Font.boldSystemFont(15), C.ink); w.addSpacer(6); text(w, 'Open Scriptable and run the Spending script to connect.', Font.systemFont(12), C.mute); return w; }
  const over = s.monthly > 0 && s.left < 0;
  if (family === 'small') {
    w.setPadding(12, 12, 12, 12);
    const top = w.addStack(); text(top, s.name, Font.semiboldSystemFont(12), C.mute); top.addSpacer();
    if (s.todo) text(top, '⚑' + s.todo, Font.semiboldSystemFont(11), C.gold);
    w.addSpacer(4);
    const mid = w.addStack(); mid.addSpacer(); const img = mid.addImage(ring(s, 220, true)); img.imageSize = new Size(108, 108); mid.addSpacer();
    w.addSpacer();
  } else {
    w.setPadding(14, 16, 14, 16);
    const row = w.addStack(); row.centerAlignContent();
    const img = row.addImage(ring(s, 260, true)); img.imageSize = new Size(118, 118);
    row.addSpacer(16);
    const col = row.addStack(); col.layoutVertically();
    text(col, s.name + ' · ' + s.month, Font.semiboldSystemFont(13), C.mute);
    col.addSpacer(4);
    text(col, s.monthly > 0 ? 'Spent ' + f3(s.spent) + ' of ' + f3(s.monthly) : 'Spent ' + f3(s.spent), Font.mediumSystemFont(13), C.ink, 1);
    col.addSpacer(3);
    const free = s.left - (s.due || 0);
    if (s.monthly > 0 && !over) text(col, free >= 0 ? f3(free / Math.max(1, s.daysLeft)) + ' / day for ' + s.daysLeft + ' days' + (s.due ? ' · after bills' : '') : 'Bills to come exceed what’s left', Font.systemFont(12), free >= 0 ? C.mute : C.over, 1);
    if (over) text(col, 'Over by ' + f3(-s.left), Font.semiboldSystemFont(12), C.over, 1);
    col.addSpacer(3);
    text(col, 'Today ' + f3(s.today), Font.systemFont(12), C.mute, 1);
    if (s.todo) { col.addSpacer(3); text(col, s.todo + (s.todo === 1 ? ' needs a category' : ' need a category'), Font.semiboldSystemFont(12), C.gold, 1); }
    row.addSpacer();
  }
  if (stale) { const f = w.addStack(); text(f, 'Offline · ' + new Date(s.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), Font.systemFont(10), C.mute); }
  return w;
}

// ---------- run ----------
let cfg = savedLink();
if (config.runsInApp) {
  if (cfg) {
    const a = new Alert(); a.title = 'Spending widget'; a.message = 'Connected. Preview the widget or change the Web app link.';
    a.addAction('Preview'); a.addAction('Change link'); a.addCancelAction('Close');
    const pick = await a.presentAlert();
    if (pick === 1) cfg = await askLink();
    if (pick === -1) { Script.complete(); return; }
  } else cfg = await askLink();
}
let s = null, stale = false;
if (cfg) {
  try { s = compute(await fetchSheet(cfg)); writeCache(s); }
  catch (e) { s = readCache(); stale = true; if (!s && config.runsInApp) { const a = new Alert(); a.title = 'Couldn’t reach your Sheet'; a.message = String(e.message || e); a.addAction('OK'); await a.presentAlert(); } }
}
const family = config.widgetFamily || 'medium';
const widget = build(s, family, stale);
if (config.runsInWidget) Script.setWidget(widget);
else if (family === 'small') await widget.presentSmall(); else await widget.presentMedium();
Script.complete();
