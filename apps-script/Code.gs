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
    const fns = { apiGet: apiGet, apiPut: apiPut, apiAdd: apiAdd, apiClear: apiClear, apiDeleteRow: apiDeleteRow };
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
  props.setProperty('uncatSeen', JSON.stringify(seen.slice(-400)));
  if (silent) return;
  if (fresh.length <= 3) {
    fresh.forEach(function (r) { ntfy_('Needs a category: ' + r[1] + ' OMR', (r[2] || 'Unknown merchant') + '\n' + r[0]); });
  } else {
    ntfy_(fresh.length + ' purchases need a category', fresh.map(function (r) { return r[1] + ' · ' + (r[2] || '?'); }).join('\n'));
  }
}

function ntfy_(title, message) {
  if (!NTFY_TOPIC || NTFY_TOPIC === 'PUT-YOUR-TOPIC-HERE') throw new Error('Set NTFY_TOPIC first');
  UrlFetchApp.fetch('https://ntfy.sh/' + encodeURIComponent(NTFY_TOPIC), {
    method: 'post',
    payload: Utilities.newBlob(message, 'text/plain; charset=utf-8').getBytes(),
    contentType: 'text/plain; charset=utf-8',
    headers: { Title: title.replace(/[^\x20-\x7E]/g, ''), Tags: 'label', Click: APP_URL },
    muteHttpExceptions: true
  });
}

// Run once from the editor to approve access, then deploy.
function authorize() { Logger.log(ss_().getName() + ' / ' + page_().getName()); }
