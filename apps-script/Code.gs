// Spending — home-screen web app for the "Expense Tracker" Sheet.
const SHEET_ID = '1zH7kfHWunkIZUnNV8imqYaBR3KNLhMzzhkR3pUxWe5o';
const PAGE_NAME = 'Spending App (page).html'; // the app's page in your Drive (newest copy is used)
const APP_KEY = 'PUT-YOUR-KEY-HERE';
// ntfy.sh topic for "needs a category" pushes. Anyone who knows it can read/send, so make it long and random.
const NTFY_TOPIC = 'PUT-YOUR-TOPIC-HERE';
const APP_URL = 'https://muhanadkindi.github.io/spending/#todo';

function doGet(e) {
  if (!e || !e.parameter || e.parameter.k !== APP_KEY) {
    return HtmlService.createHtmlOutput('<p style="font:16px sans-serif;padding:24px">Not found.</p>');
  }
  const html = page_().getBlob().getDataAsString();
  return HtmlService.createHtmlOutput(html)
    .setTitle('Spending')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .addMetaTag('apple-mobile-web-app-capable', 'yes')
    .addMetaTag('mobile-web-app-capable', 'yes');
}

function page_() {
  const it = DriveApp.getFilesByName(PAGE_NAME);
  let best = null;
  while (it.hasNext()) { const f = it.next(); if (!f.isTrashed() && (!best || f.getDateCreated() > best.getDateCreated())) best = f; }
  if (!best) throw new Error('Page file not found in Drive: ' + PAGE_NAME);
  return best;
}

// JSON API used by the home-screen app on GitHub Pages
function doPost(e) {
  const out = function (o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); };
  try {
    const d = JSON.parse(e.postData.contents);
    const fns = { apiGet: apiGet, apiPut: apiPut, apiAdd: apiAdd, apiClear: apiClear, apiDeleteRow: apiDeleteRow, apiLocate: apiLocate, apiBatch: apiBatch };
    if (!fns[d.fn]) throw new Error('Unknown call');
    return out({ ok: true, result: fns[d.fn].apply(null, [d.k].concat(d.args || [])) });
  } catch (err) {
    return out({ ok: false, error: String(err && err.message || err) });
  }
}

function chk_(k) { if (k !== APP_KEY) throw new Error('Unauthorized'); }
function ss_() { return SpreadsheetApp.openById(SHEET_ID); }

// 'YYYY-MM-DD HH:MM:SS' strings become real dates in the Sheet's time zone
function cell_(v) {
  if (typeof v === 'string') {
    const m = v.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/);
    if (m) return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  }
  return v;
}

function apiGet(k, ranges) {
  chk_(k);
  const s = ss_();
  return ranges.map(function (r) {
    try {
      const v = s.getRange(r).getDisplayValues();
      let n = v.length;
      while (n > 0 && v[n - 1].every(function (x) { return x === ''; })) n--;
      return v.slice(0, n);
    } catch (e) { return null; }
  });
}

function apiPut(k, range, values) {
  chk_(k);
  ss_().getRange(range).setValues(values.map(function (row) { return row.map(cell_); }));
  return true;
}

function apiAdd(k, range, values) {
  chk_(k);
  const sh = ss_().getSheetByName(range.split('!')[0]);
  values.forEach(function (row) { sh.appendRow(row.map(cell_)); });
  return true;
}

function apiClear(k, ranges) {
  chk_(k);
  const s = ss_();
  ranges.forEach(function (r) { s.getRange(r).clearContent(); });
  return true;
}

function apiDeleteRow(k, sheet, row) {
  chk_(k);
  if (row < 2) throw new Error('Bad row');
  ss_().getSheetByName(sheet).deleteRow(row);
  return true;
}

// ---------- one trip for a whole save ----------
// The app sends every check and write of one save together, so a save is one call (1–3 s) instead of four or five.
// Ops: {op:'check', range, text:{col:value}, num:{col:value}} · {op:'put', range, values} · {op:'add', range, values}
//      {op:'clear', ranges} · {op:'del', sheet, row} · {op:'rule', key, cat} (cat null = forget the rule)
// Every check runs first: if a row no longer holds what the app saw, nothing is written.
// The lock makes saves from the app and the SMS script wait for each other instead of colliding.
const CHANGED_ = 'The Sheet changed — refreshed, try again';
function num_(v) { const n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, '')); return isNaN(n) ? 0 : n; }
function apiBatch(k, ops) {
  chk_(k);
  if (!Array.isArray(ops)) throw new Error('Bad batch');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const s = ss_();
    ops.forEach(function (o) {
      if (o.op !== 'check') return;
      const x = s.getRange(o.range).getDisplayValues()[0] || [];
      Object.keys(o.text || {}).forEach(function (c) { if (String(x[c] || '') !== o.text[c]) throw new Error(CHANGED_); });
      Object.keys(o.num || {}).forEach(function (c) { if (Math.abs(num_(x[c]) - o.num[c]) > 0.0005) throw new Error(CHANGED_); });
    });
    return ops.map(function (o) {
      if (o.op === 'check') return null;
      if (o.op === 'put') { s.getRange(o.range).setValues(o.values.map(function (row) { return row.map(cell_); })); return true; }
      if (o.op === 'add') {
        const sh = s.getSheetByName(o.range.split('!')[0]);
        o.values.forEach(function (row) { sh.appendRow(row.map(cell_)); });
        return sh.getLastRow();
      }
      if (o.op === 'clear') { o.ranges.forEach(function (r) { s.getRange(r).clearContent(); }); return true; }
      if (o.op === 'del') { if (!(o.row >= 2)) throw new Error('Bad row'); s.getSheetByName(o.sheet).deleteRow(o.row); return true; }
      if (o.op === 'rule') return rule_(s, String(o.key || '').toLowerCase(), o.cat);
      throw new Error('Unknown op: ' + o.op);
    });
  } finally {
    lock.releaseLock();
  }
}
// Rules: A keyword · B category. A new rule goes on top (the SMS script reads them in order).
function rule_(s, key, cat) {
  if (!key) throw new Error('Bad rule');
  const sh = s.getSheetByName('Rules'), n = sh.getLastRow() - 1;
  const keys = n > 0 ? sh.getRange(2, 1, n, 1).getValues() : [];
  let i = -1;
  for (let j = 0; j < keys.length; j++) if (String(keys[j][0]).trim().toLowerCase() === key) { i = j; break; }
  if (cat === null || cat === undefined) { if (i >= 0) sh.deleteRow(i + 2); return true; }
  if (i >= 0) { sh.getRange(i + 2, 2).setValue(cat); return true; }
  if (n > 0) { sh.insertRowBefore(2); sh.getRange(2, 1, 1, 2).setValues([[key, cat]]); } else sh.appendRow([key, cat]);
  return true;
}

// ---------- location for bank-SMS purchases ----------
// The iPhone Shortcut calls this right after it logs a bank SMS: {k, fn:'apiLocate', args:[lat, lon]}.
// It writes "lat,lon" into column H of the newest Log row that has no location yet,
// as long as that row is from the last 30 minutes (so a failed SMS log never gets a stale row's pin).
function apiLocate(k, lat, lon) {
  chk_(k);
  lat = Number(String(lat).replace(',', '.')); lon = Number(String(lon).replace(',', '.'));
  if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error('Bad location');
  const sh = ss_().getSheetByName('Log');
  const last = sh.getLastRow();
  if (last < 2) return false;
  const n = Math.min(5, last - 1);
  const rows = sh.getRange(last - n + 1, 1, n, 8).getValues();
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (r[0] === '' || r[1] === '') continue;
    if (String(r[7]).trim()) return false;            // newest purchase already has a location
    const when = r[0] instanceof Date ? r[0].getTime() : Date.parse(String(r[0]).replace(/\s+/g, ' '));
    if (isFinite(when) && Date.now() - when > 30 * 60 * 1000) return false;
    sh.getRange(last - n + 1 + i, 8).setValue(lat.toFixed(5) + ',' + lon.toFixed(5));
    return true;
  }
  return false;
}

// ---------- "needs a category" notifications ----------
// A Log row needs a category when it didn't come from the app and its category is blank or "Other".
// Run setupNotifications() once from the editor: it approves access, remembers today's backlog
// (no flood of old pushes) and checks every 5 minutes after that.
function setupNotifications() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'checkUncategorised') ScriptApp.deleteTrigger(t);
  });
  checkUncategorised_(true);
  ScriptApp.newTrigger('checkUncategorised').timeBased().everyMinutes(5).create();
  ntfy_('Notifications on', 'You will get a push when a purchase needs a category.');
}

function checkUncategorised() { checkUncategorised_(false); }

function checkUncategorised_(silent) {
  const sh = ss_().getSheetByName('Log');
  const n = sh.getLastRow() - 1;
  if (n < 1) return;
  const rows = sh.getRange(2, 1, n, 5).getDisplayValues();
  const props = PropertiesService.getScriptProperties();
  const seen = JSON.parse(props.getProperty('uncatSeen') || '[]');
  const known = {}; seen.forEach(function (id) { known[id] = 1; });
  const fresh = [];
  rows.forEach(function (r) {
    const cat = String(r[3]).trim();
    if (!r[0] || r[1] === '' || String(r[4]).trim() === 'app' || (cat && cat !== 'Other')) return;
    const id = r[0] + '|' + r[1] + '|' + r[2];
    if (known[id]) return;
    known[id] = 1; seen.push(id); fresh.push(r);
  });
  if (!fresh.length) return;
  if (!silent) {
    // send first, remember after: if ntfy refuses, the same rows are tried again in 5 minutes
    if (fresh.length <= 3) {
      fresh.forEach(function (r) { ntfy_('Needs a category: ' + r[1] + ' OMR', (r[2] || 'Unknown merchant') + '\n' + r[0]); });
    } else {
      ntfy_(fresh.length + ' purchases need a category', fresh.map(function (r) { return r[1] + ' · ' + (r[2] || '?'); }).join('\n'));
    }
  }
  props.setProperty('uncatSeen', JSON.stringify(seen.slice(-400)));
}

function ntfy_(title, message) {
  if (!NTFY_TOPIC || NTFY_TOPIC === 'PUT-YOUR-TOPIC-HERE') throw new Error('Set NTFY_TOPIC first');
  // ntfy.sh sometimes turns away Google's shared servers (rate limit), so try a few times and say why it failed.
  let code = 0, body = '';
  for (let i = 0; i < 3; i++) {
    if (i) Utilities.sleep(3000 * i);
    const r = UrlFetchApp.fetch('https://ntfy.sh/' + encodeURIComponent(NTFY_TOPIC), {
      method: 'post',
      payload: Utilities.newBlob(message, 'text/plain; charset=utf-8').getBytes(),
      contentType: 'text/plain; charset=utf-8',
      headers: { Title: title.replace(/[^\x20-\x7E]/g, ''), Tags: 'label', Click: APP_URL },
      muteHttpExceptions: true
    });
    code = r.getResponseCode(); body = r.getContentText().slice(0, 300);
    if (code >= 200 && code < 300) { Logger.log('ntfy: sent "' + title + '"'); return true; }
  }
  throw new Error('ntfy refused the push (' + code + '): ' + body);
}

// Run once from the editor to approve access, then deploy.
function authorize() { Logger.log(ss_().getName() + ' / ' + page_().getName()); }
