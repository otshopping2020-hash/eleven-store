/**
 * Eleven Store backend. Bound to the "Eleven Store - لوحة التحكم" spreadsheet.
 * Deploy > New deployment > Web app: Execute as "Me", access "Anyone".
 */
const SH = {
  products: 'المنتجات', variants: 'المقاسات والأسعار', images: 'الصور',
  collections: 'الأقسام', shipping: 'الشحن', settings: 'الإعدادات', orders: 'الطلبات'
};

function table_(name) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name);
  const vals = sh.getDataRange().getValues();
  const head = vals.shift().map(String);
  return { sh, head, rows: vals.filter(r => r.some(c => c !== '' && c !== null)) };
}
function objects_(name) {
  const t = table_(name);
  return t.rows.map(r => Object.fromEntries(t.head.map((h, i) => [h, r[i]])));
}
function settings_() {
  const s = {};
  objects_(SH.settings).forEach(r => s[String(r['الإعداد']).trim()] = r['القيمة']);
  return s;
}
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || 'data';
  if (action === 'stock') {
    const h = e.parameter.h;
    return json_(objects_(SH.variants).filter(v => v.handle === h)
      .map(v => ({ color: String(v['اللون']), size: String(v['المقاس']), qty: Number(v['المخزون']) || 0, price: Number(v['السعر']) || 0 })));
  }
  const s = settings_(); delete s.deploy_hook;
  return json_({
    products: objects_(SH.products), variants: objects_(SH.variants), images: objects_(SH.images),
    collections: objects_(SH.collections), shipping: objects_(SH.shipping), settings: s
  });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const o = JSON.parse(e.postData.contents);
    if (!o.name || !o.phone || !o.gov || !o.addr || !Array.isArray(o.items) || !o.items.length) return json_({ ok: false, error: 'missing' });
    const s = settings_();
    const vt = table_(SH.variants);
    const col = n => vt.head.indexOf(n);
    const cH = col('handle'), cC = col('اللون'), cS = col('المقاس'), cP = col('السعر'), cQ = col('المخزون');
    const titles = {}; objects_(SH.products).forEach(p => titles[p.handle] = p['الاسم بالعربي']);
    const lines = [], updates = [], short = [];
    let count = 0, sub = 0;
    o.items.forEach(it => {
      const qty = Math.max(1, Math.min(50, parseInt(it.qty, 10) || 1));
      const idx = vt.rows.findIndex(r => r[cH] === it.h && String(r[cC]) === String(it.color || '') && String(r[cS]) === String(it.size || ''));
      if (idx < 0) { short.push(it.h); return; }
      const row = vt.rows[idx];
      const stock = Number(row[cQ]) || 0;
      if (stock < qty) { short.push(titles[it.h] || it.h); return; }
      row[cQ] = stock - qty;
      updates.push([idx + 2, row[cQ]]);
      const price = Number(row[cP]) || 0;
      count += qty; sub += price * qty;
      lines.push((titles[it.h] || it.h) + ' | ' + [it.color, it.size].filter(Boolean).join(' / ') + ' × ' + qty + ' = ' + (price * qty));
    });
    if (short.length) return json_({ ok: false, error: 'stock', items: short });
    updates.forEach(([r, q]) => vt.sh.getRange(r, cQ + 1).setValue(q));
    const freeQty = Number(s.free_shipping_qty) || 0;
    const shipRow = objects_(SH.shipping).find(r => String(r['المحافظة']).trim() === String(o.gov).trim());
    const ship = freeQty && count >= freeQty ? 0 : (shipRow ? Number(shipRow['سعر الشحن']) || 0 : 0);
    const osh = SpreadsheetApp.getActive().getSheetByName(SH.orders);
    const props = PropertiesService.getScriptProperties();
    const num = (Number(props.getProperty('lastOrder')) || 1000) + 1;
    props.setProperty('lastOrder', String(num));
    osh.appendRow([num, new Date(), o.name, "'" + o.phone, o.gov, o.addr, o.notes || '', lines.join('\n'), count, sub, ship, sub + ship, 'جديد']);
    props.setProperty('dirty', '1');
    return json_({ ok: true, order: num, count, subtotal: sub, shipping: ship, total: sub + ship, lines });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

/* ---------- site rebuild ---------- */
function onEdit(e) {
  const n = e && e.range && e.range.getSheet().getName();
  if (n && n !== SH.orders) PropertiesService.getScriptProperties().setProperty('dirty', '1');
}
function rebuildIfDirty() {
  const p = PropertiesService.getScriptProperties();
  if (p.getProperty('dirty') !== '1') return;
  p.deleteProperty('dirty');
  rebuildNow_();
}
function rebuildNow_() {
  const hook = settings_().deploy_hook;
  if (!hook) return false;
  UrlFetchApp.fetch(String(hook), { method: 'post', muteHttpExceptions: true });
  return true;
}
function updateSiteNow() {
  const ok = rebuildNow_();
  SpreadsheetApp.getActive().toast(ok ? 'الموقع بيتحدث، هيظهر التعديل خلال دقيقتين.' : 'مفيش رابط تحديث في الإعدادات.', 'Eleven');
}
function onOpen() {
  SpreadsheetApp.getUi().createMenu('🛍️ Eleven')
    .addItem('تحديث الموقع دلوقتي', 'updateSiteNow')
    .addToUi();
}
/** Run once after pasting the code: creates the 5-minute auto-update trigger. */
function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('rebuildIfDirty').timeBased().everyMinutes(5).create();
  const osh = SpreadsheetApp.getActive().getSheetByName(SH.orders);
  const rule = SpreadsheetApp.newDataValidation().requireValueInList(['جديد', 'اتأكد', 'اتشحن', 'اتسلم', 'مرتجع', 'ملغي'], true).build();
  osh.getRange('M2:M').setDataValidation(rule);
}
