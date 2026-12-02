import { executeA4Print } from './customerPrintTemplates.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[ch]));

const toCount = value => {
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.trunc(num) : 0;
};

const hasAnyPacking = pack => Boolean(
  pack && (toCount(pack.boxes) > 0 || toCount(pack.bags) > 0 || toCount(pack.pBags) > 0 || toCount(pack.others) > 0 || String(pack.othersText || '').trim())
);

const findWarehouseMeta = (warehouseId, fallbackName, fallbackCode, invoice, warehousesList = []) => {
  const idStr = warehouseId != null && warehouseId !== '' ? String(warehouseId) : '';
  const matchList = idStr ? (warehousesList || []).find(w => String(w.id) === idStr) : null;
  const matchItem = idStr ? (invoice?.items || []).find(i => String(i.warehouseId) === idStr) : null;
  const matchSection = idStr ? (invoice?.warehouseSections || []).find(s => String(s.warehouseId) === idStr) : null;
  const fromPrimary = idStr && String(invoice?.warehouseId) === idStr;

  const resolvedId = warehouseId ?? matchList?.id ?? matchItem?.warehouseId ?? matchSection?.warehouseId ?? null;
  const name = fallbackName || matchSection?.warehouseName || matchItem?.warehouseName || matchList?.name || (fromPrimary ? invoice?.warehouseName : '') || (resolvedId != null ? `Warehouse #${resolvedId}` : 'Unassigned Warehouse');
  const code = fallbackCode || matchSection?.warehouseCode || matchItem?.warehouseCode || matchList?.code || (fromPrimary ? invoice?.warehouseCode : '') || '';
  const key = resolvedId != null ? `wh:${resolvedId}` : `name:${String(name).toLowerCase()}`;
  return { key, warehouseId: resolvedId, warehouseCode: code, warehouseName: name };
};

/**
 * Extracts normalized per-warehouse packing entries for one invoice across
 * warehouseSections, warehousePacking map, or fallback primary/item warehouse.
 */
export function invoiceWarehousePackingRows(invoice, warehousesList = []) {
  if (!invoice) return [];
  const byWarehouse = new Map();

  const addSlice = (meta, packing) => {
    const existing = byWarehouse.get(meta.key) || {
      ...meta,
      boxes: 0,
      bags: 0,
      pBags: 0,
      others: 0,
      othersTexts: [],
    };
    existing.boxes += toCount(packing?.boxes);
    existing.bags += toCount(packing?.bags);
    existing.pBags += toCount(packing?.pBags);
    existing.others += toCount(packing?.others);
    const text = String(packing?.othersText || '').trim();
    if (text && !existing.othersTexts.includes(text)) existing.othersTexts.push(text);
    byWarehouse.set(meta.key, existing);
  };

  const sections = invoice.warehouseSections || [];
  if (sections.length > 0) {
    for (const sec of sections) {
      const meta = findWarehouseMeta(sec.warehouseId, sec.warehouseName, sec.warehouseCode, invoice, warehousesList);
      addSlice(meta, sec.packing || sec.billPacking || {});
    }
  } else if (invoice.warehousePacking && Object.keys(invoice.warehousePacking).length > 0) {
    for (const [whId, packing] of Object.entries(invoice.warehousePacking)) {
      const meta = findWarehouseMeta(whId, '', '', invoice, warehousesList);
      addSlice(meta, packing || {});
    }
    for (const item of invoice.items || []) {
      const meta = findWarehouseMeta(item.warehouseId, item.warehouseName, item.warehouseCode, invoice, warehousesList);
      if (!byWarehouse.has(meta.key)) addSlice(meta, {});
    }
  } else {
    const itemWhs = [];
    const seenWh = new Set();
    for (const item of invoice.items || []) {
      const meta = findWarehouseMeta(item.warehouseId, item.warehouseName, item.warehouseCode, invoice, warehousesList);
      if (!seenWh.has(meta.key)) {
        seenWh.add(meta.key);
        itemWhs.push(meta);
      }
    }
    const primaryMeta = invoice.warehouseId || invoice.warehouseName
      ? findWarehouseMeta(invoice.warehouseId, invoice.warehouseName, invoice.warehouseCode, invoice, warehousesList)
      : (itemWhs[0] || findWarehouseMeta(null, 'Main Warehouse', '', invoice, warehousesList));

    if (itemWhs.length <= 1) {
      addSlice(itemWhs[0] || primaryMeta, invoice.packing || {});
    } else {
      for (const meta of itemWhs) {
        addSlice(meta, meta.key === primaryMeta.key ? (invoice.packing || {}) : {});
      }
      if (!byWarehouse.has(primaryMeta.key) && hasAnyPacking(invoice.packing)) {
        addSlice(primaryMeta, invoice.packing);
      }
    }
  }

  return [...byWarehouse.values()].map(entry => ({
    ...entry,
    othersText: entry.othersTexts.join('; '),
  }));
}

/**
 * Builds a unified loading sheet grouped per warehouse with per-invoice counts,
 * per-warehouse totals, and grand trip totals.
 */
export function buildDeliveryLoadingSheet(trip, warehousesList = []) {
  const specialSet = new Set((trip?.specialInvoiceIds || []).map(String));
  const warehouseGroups = new Map();
  const invoices = trip?.invoices || [];

  for (const invoice of invoices) {
    const perWhRows = invoiceWarehousePackingRows(invoice, warehousesList);
    for (const slice of perWhRows) {
      let group = warehouseGroups.get(slice.key);
      if (!group) {
        group = {
          warehouseKey: slice.key,
          warehouseId: slice.warehouseId,
          warehouseCode: slice.warehouseCode,
          warehouseName: slice.warehouseName,
          rows: [],
          totals: { boxes: 0, bags: 0, pBags: 0, others: 0, othersTexts: [] },
        };
        warehouseGroups.set(slice.key, group);
      }
      group.rows.push({
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber || `INV-${invoice.id}`,
        customerName: invoice.customerName || '—',
        customerAddress: invoice.customerAddress || invoice.address || '—',
        isSpecial: specialSet.has(String(invoice.id)),
        boxes: slice.boxes,
        bags: slice.bags,
        pBags: slice.pBags,
        others: slice.others,
        othersText: slice.othersText || '',
      });
      group.totals.boxes += slice.boxes;
      group.totals.bags += slice.bags;
      group.totals.pBags += slice.pBags;
      group.totals.others += slice.others;
      if (slice.othersText && !group.totals.othersTexts.includes(slice.othersText)) {
        group.totals.othersTexts.push(slice.othersText);
      }
    }
  }

  const orderedWarehouses = [...warehouseGroups.values()]
    .sort((a, b) => String(a.warehouseName || '').localeCompare(String(b.warehouseName || ''), undefined, { sensitivity: 'base' }))
    .map(group => ({
      ...group,
      totals: {
        ...group.totals,
        othersText: group.totals.othersTexts.join('; '),
      },
    }));

  const totals = orderedWarehouses.reduce((acc, group) => {
    acc.boxes += group.totals.boxes;
    acc.bags += group.totals.bags;
    acc.pBags += group.totals.pBags;
    acc.others += group.totals.others;
    if (group.totals.othersText && !acc.othersTexts.includes(group.totals.othersText)) {
      acc.othersTexts.push(group.totals.othersText);
    }
    return acc;
  }, {
    boxes: 0,
    bags: 0,
    pBags: 0,
    others: 0,
    othersTexts: [],
    warehouseCount: orderedWarehouses.length,
    invoiceCount: invoices.length,
  });

  return {
    warehouses: orderedWarehouses,
    totals: {
      ...totals,
      othersText: totals.othersTexts.join('; '),
    },
  };
}

export function deliveryWarehouseSummary(trip, warehousesList = []) {
  const sheet = buildDeliveryLoadingSheet(trip, warehousesList);
  const names = sheet.warehouses.map(w => w.warehouseName).filter(Boolean);
  if (names.length > 0) return names.join(', ');
  return trip?.warehouseName || '—';
}

export function formatOthersSummary(others, othersText) {
  const count = toCount(others);
  const text = String(othersText || '').trim();
  if (count > 0 && text) return `${count} (${text})`;
  if (text) return text;
  return String(count);
}

export function loadingSheetPrintHtml(trip, warehousesList = []) {
  const sheet = buildDeliveryLoadingSheet(trip, warehousesList);
  const driverDisplay = [trip?.driverName, trip?.driverPhone].filter(Boolean).join(' · ') || '—';
  const assistantDisplay = [trip?.assistantStaffName, trip?.assistantStaffPhone].filter(Boolean).join(' · ') || '—';
  const warehouseDisplay = deliveryWarehouseSummary(trip, warehousesList);
  const generated = new Date().toLocaleString();

  const metaItems = [
    ['Delivery Number', trip?.deliveryNumber || '—'],
    ['Route', trip?.routeName || '—'],
    ['Vehicle', trip?.vehicleNumber || '—'],
    ['Scheduled Date', trip?.scheduledDate || '—'],
    ['Driver', driverDisplay],
    ['Delivery Assistant', assistantDisplay],
    ['Warehouses', warehouseDisplay],
    ['Invoices', String(sheet.totals.invoiceCount)],
  ];

  const warehouseSectionsHtml = sheet.warehouses.length > 0
    ? sheet.warehouses.map((group, idx) => `
      <section class="wh-section">
        <div class="wh-head">
          <div>
            <strong>${idx + 1}. ${esc(group.warehouseName)}${group.warehouseCode ? ` (${esc(group.warehouseCode)})` : ''}</strong>
            <span>${group.rows.length} invoice${group.rows.length === 1 ? '' : 's'}</span>
          </div>
          <div class="wh-pills">
            <span>Box: <b>${group.totals.boxes}</b></span>
            <span>Bag: <b>${group.totals.bags}</b></span>
            <span>P. Bag: <b>${group.totals.pBags}</b></span>
            <span>Others: <b>${esc(formatOthersSummary(group.totals.others, group.totals.othersText))}</b></span>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width:17%;text-align:left;">Invoice</th>
              <th style="width:35%;text-align:left;">Customer</th>
              <th style="width:9%;text-align:right;">Box</th>
              <th style="width:9%;text-align:right;">Bag</th>
              <th style="width:10%;text-align:right;">P. Bag</th>
              <th style="width:13%;text-align:right;">Others</th>
              <th style="width:7%;text-align:center;">Loaded</th>
            </tr>
          </thead>
          <tbody>
            ${group.rows.map(r => `
              <tr>
                <td><strong>${esc(r.invoiceNumber)}</strong>${r.isSpecial ? ' <span class="urgent-tag">URGENT</span>' : ''}</td>
                <td><b>${esc(r.customerName)}</b>${r.customerAddress && r.customerAddress !== '—' ? `<small>${esc(r.customerAddress)}</small>` : ''}</td>
                <td class="num">${r.boxes}</td>
                <td class="num">${r.bags}</td>
                <td class="num">${r.pBags}</td>
                <td class="num">${esc(formatOthersSummary(r.others, r.othersText))}</td>
                <td class="check-cell">☐</td>
              </tr>
            `).join('')}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="2">Total — ${esc(group.warehouseName)}</td>
              <td class="num">${group.totals.boxes}</td>
              <td class="num">${group.totals.bags}</td>
              <td class="num">${group.totals.pBags}</td>
              <td class="num">${esc(formatOthersSummary(group.totals.others, group.totals.othersText))}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </section>
    `).join('')
    : '<p class="empty-msg">No invoices or packing counts found for this delivery.</p>';

  return `<!doctype html><html><head><meta charset="utf-8"><title>Loading Sheet · ${esc(trip?.deliveryNumber || 'Delivery')}</title><style>
@page { size: A4 portrait; margin: 10mm 12mm; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
body { margin: 0; font: 11px/1.4 "Segoe UI", Arial, sans-serif; color: #0f172a; background: #fff; }
.print-controls { padding: 6px 12px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; text-align: right; margin-bottom: 8px; }
.print-controls button { padding: 5px 12px; margin-left: 6px; cursor: pointer; border-radius: 4px; border: 1px solid #cbd5e1; background: #fff; font-size: 11px; font-weight: 600; }
.doc-head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0284c7; padding-bottom: 8px; margin-bottom: 10px; }
.brand-row { display: flex; align-items: center; gap: 10px; }
.logo { width: 32px; height: 32px; border-radius: 5px; background: #0284c7; color: #fff; font-weight: 800; display: flex; align-items: center; justify-content: center; font-size: 13px; }
.brand-name { font-size: 16px; font-weight: 800; color: #0f172a; }
.brand-sub { font-size: 9px; color: #64748b; }
.title-box { text-align: right; }
.title-box h1 { margin: 0; font-size: 16px; font-weight: 800; color: #0369a1; letter-spacing: .02em; }
.title-box .doc-no { font-size: 12px; font-weight: 700; color: #0f172a; }
.title-box small { color: #64748b; font-size: 9px; }
.meta-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 8px 10px; margin-bottom: 12px; }
.meta-grid dt { font-size: 8.5px; text-transform: uppercase; font-weight: 700; color: #64748b; }
.meta-grid dd { margin: 1px 0 0; font-size: 10.5px; font-weight: 600; color: #0f172a; overflow-wrap: anywhere; }
.wh-section { margin-bottom: 12px; border: 1px solid #cbd5e1; border-radius: 6px; overflow: hidden; break-inside: avoid; page-break-inside: avoid; }
.wh-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; padding: 7px 10px; background: #f0f9ff; border-bottom: 1px solid #bae6fd; }
.wh-head strong { font-size: 11.5px; color: #0369a1; }
.wh-head span { font-size: 9.5px; color: #475569; margin-left: 8px; }
.wh-pills { display: flex; gap: 10px; flex-wrap: wrap; font-size: 10px; color: #334155; }
.wh-pills b { color: #0f172a; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
th { background: #fafbfc; color: #475569; font-size: 9px; font-weight: 700; text-transform: uppercase; padding: 5px 7px; border-bottom: 1px solid #cbd5e1; }
td { padding: 5px 7px; border-bottom: 1px solid #f1f5f9; font-size: 10px; vertical-align: middle; overflow-wrap: anywhere; }
td small { display: block; color: #64748b; font-size: 8.5px; }
td.num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
td.check-cell { text-align: center; font-size: 12px; color: #64748b; }
tfoot td { background: #f0f9ff; border-top: 2px solid #bae6fd; border-bottom: 0; font-weight: 700; color: #0f172a; }
tfoot td.num { color: #0369a1; }
.urgent-tag { display: inline-block; padding: 1px 4px; border-radius: 3px; background: #fef3c7; color: #92400e; font-size: 8px; font-weight: 700; vertical-align: middle; }
.grand-total { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 9px 12px; border: 1.5px solid #0284c7; border-radius: 6px; background: #f0f9ff; margin-top: 8px; break-inside: avoid; }
.grand-total strong { font-size: 11.5px; color: #0369a1; text-transform: uppercase; }
.grand-metrics { display: flex; gap: 16px; flex-wrap: wrap; font-size: 11px; }
.grand-metrics span b { color: #0f172a; font-size: 12px; }
.signatures { display: flex; justify-content: space-between; gap: 30px; margin-top: 22px; break-inside: avoid; }
.sig { flex: 1; border-top: 1px solid #94a3b8; padding-top: 4px; font-size: 9.5px; color: #475569; }
.sig b { display: block; color: #0f172a; }
.empty-msg { padding: 24px; text-align: center; color: #64748b; border: 1px dashed #cbd5e1; border-radius: 6px; }
@media print { .print-controls { display: none !important; } }
</style></head><body>
<div class="print-controls"><button data-print-action="print">Print Loading Sheet</button><button data-print-action="close">Close</button></div>
<header class="doc-head">
  <div class="brand-row">
    <div class="logo">NBH</div>
    <div><div class="brand-name">NBH ENTERPRISE</div><div class="brand-sub">Delivery Dispatch &amp; Warehouse Loading Sheet</div></div>
  </div>
  <div class="title-box">
    <h1>LOADING SHEET</h1>
    <div class="doc-no">${esc(trip?.deliveryNumber || '—')}</div>
    <small>Generated ${esc(generated)}</small>
  </div>
</header>
<dl class="meta-grid">
  ${metaItems.map(([label, val]) => `<div><dt>${esc(label)}</dt><dd>${esc(val)}</dd></div>`).join('')}
</dl>
${warehouseSectionsHtml}
<div class="grand-total">
  <strong>Trip Total (${sheet.totals.warehouseCount} Warehouse${sheet.totals.warehouseCount === 1 ? '' : 's'} · ${sheet.totals.invoiceCount} Invoice${sheet.totals.invoiceCount === 1 ? '' : 's'})</strong>
  <div class="grand-metrics">
    <span>Box: <b>${sheet.totals.boxes}</b></span>
    <span>Bag: <b>${sheet.totals.bags}</b></span>
    <span>P. Bag: <b>${sheet.totals.pBags}</b></span>
    <span>Others: <b>${esc(formatOthersSummary(sheet.totals.others, sheet.totals.othersText))}</b></span>
  </div>
</div>
<div class="signatures">
  <div class="sig"><b>Warehouse Dispatch Officer</b>Verified stock loaded per warehouse</div>
  <div class="sig"><b>Delivery Assistant (${esc(trip?.assistantStaffName || '—')})</b>Confirmed packages loaded onto ${esc(trip?.vehicleNumber || 'vehicle')}</div>
  <div class="sig"><b>Driver (${esc(trip?.driverName || '—')})</b>Trip release sign-off</div>
</div>
</body></html>`;
}

export const printDeliveryLoadingSheet = (trip, warehousesList = []) =>
  executeA4Print(loadingSheetPrintHtml(trip, warehousesList), `Loading Sheet · ${trip?.deliveryNumber || 'Delivery'}`);
