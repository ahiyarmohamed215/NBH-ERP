import { documentDateTime, documentDate } from './documentDateTime.js';
import { executeA4Print } from './customerPrintTemplates.js';
import { quotationWarehouseSections } from './quotationSections.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[c]));

const money = value => Number(value || 0).toLocaleString('en-LK', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const quotationStatusTone = status => {
  const upper = String(status || '').toUpperCase();
  if (upper === 'CREATED' || upper === 'ACCEPTED' || upper === 'CONVERTED' || upper === 'ACTIVE' || upper === 'APPROVED' || upper === 'COMPLETED' || upper === 'PAID') return 'success';
  if (upper === 'DRAFT' || upper === 'PENDING' || upper === 'PROCESSING' || upper === 'HELD') return 'pending';
  if (upper === 'REJECTED' || upper === 'EXPIRED' || upper === 'CANCELLED' || upper === 'CANCELED' || upper === 'VOIDED') return 'cancelled';
  if (upper === 'IN_SERVICE') return 'service';
  return 'neutral';
};

export function quotationPrintHtml(quotation = {}) {
  const quotationNumber = quotation.quotationNumber || quotation.quotationNo || 'Quotation';
  const status = String(quotation.status || 'CREATED').toUpperCase();
  const statusTone = quotationStatusTone(status);

  const customerName = quotation.customerName || quotation.customer?.name || 'Walk-in Customer';
  const customerCode = quotation.customerCode || quotation.customer?.customerCode || quotation.customer?.code || '';
  const customerAddress = quotation.customerAddress || quotation.customer?.address || '';
  const customerPhone = quotation.customerPhone || quotation.customer?.phone || '';
  const customerEmail = quotation.customerEmail || quotation.customer?.email || '';
  const deliveryRoute = quotation.customerDeliveryRouteName || '';

  const isExpired = Boolean(
    quotation.validUntil &&
    new Date(quotation.validUntil) < new Date() &&
    status === 'PENDING'
  );

  const preparedBy = quotation.createdBy || quotation.createdByName || quotation.salesmanName || quotation.preparedBy || '—';
  const quotationDateStr = documentDate(quotation.quotationDate || quotation.date || quotation.createdAt);
  const validUntilStr = documentDateTime(quotation.validUntil) || quotation.validUntil || '—';
  const convertedRef = quotation.convertedInvoiceNumber || (quotation.convertedInvoiceId ? `INV #${quotation.convertedInvoiceId}` : '');
  const sections = quotationWarehouseSections(quotation);
  const hasWarehouseSections = sections.length > 0;
  const warehousesText = [...new Set(sections.map(s => s.warehouseName).filter(Boolean))].join(', ');
  const sourceHeldNumbers = [...new Set([
    ...(Array.isArray(quotation.sourceHeldNumbers) ? quotation.sourceHeldNumbers : []),
    ...sections.map(s => s.billNumber),
  ].filter(Boolean))];
  const cancelReason = quotation.cancelReason || (quotation.status === 'CANCELLED' ? 'Cancelled' : '');

  const items = hasWarehouseSections
    ? sections.flatMap(s => s.items || [])
    : (Array.isArray(quotation.items) ? quotation.items : []);
  const totalItemCount = items.length;

  const subtotal = Number(quotation.subtotal ?? items.reduce((sum, item) => sum + (Number(item.quantity || 1) * Number(item.unitPrice || 0)), 0) ?? quotation.totalAmount ?? 0);
  const discount = Number(quotation.discountAmount ?? 0);
  const tax = Number(quotation.taxAmount ?? 0);
  const total = Number(quotation.totalAmount ?? (subtotal - discount + tax));
  const sourceTotal = sections.reduce((sum, s) => sum + Number(s.total || 0), 0);
  const sourceDiscount = sections.reduce((sum, s) => sum + Number(s.billDiscount || 0), 0);
  const overallDiscount = Math.max(0, discount - sourceDiscount);

  const remarksTerms = [quotation.notes, quotation.terms].filter(Boolean).join('\n\n');

  // Table rendering helper (matches invoicePrint.js 8-column layout)
  const renderTable = (pageItems, startIdx = 0) => `<table class="lines">
    <thead>
      <tr>
        <th style="width:4%;text-align:center;">#</th>
        <th style="width:28%;text-align:left;">Product / Code</th>
        <th style="width:7%;text-align:center;">Qty</th>
        <th style="width:12%;text-align:right;">Unit Price</th>
        <th style="width:12%;text-align:right;">Subtotal</th>
        <th style="width:7%;text-align:center;">Disc %</th>
        <th style="width:13%;text-align:right;">Discount</th>
        <th style="width:17%;text-align:right;">Net Total</th>
      </tr>
    </thead>
    <tbody>
      ${pageItems.length === 0 ? `<tr><td colspan="8" style="text-align:center;padding:16px;color:#64748b;">No product items in this quotation</td></tr>` : pageItems.map((item, idx) => {
        const qty = Number(item.quantity ?? item.qty ?? 1);
        const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
        const gross = qty * unitPrice;
        const net = Number(item.totalPrice ?? item.subtotal ?? (gross - Number(item.discountAmount ?? 0)));
        const lineDisc = Math.max(0, gross - net);
        const discRate = Number(item.discountRate ?? (gross > 0 && lineDisc > 0 ? ((lineDisc / gross) * 100).toFixed(1) : 0));

        return `<tr>
          <td style="text-align:center;color:#64748b;">${startIdx + idx + 1}</td>
          <td><b>${esc(item.productName || item.name || '—')}</b><small>${esc(item.productSku || item.sku || item.code || '')}</small></td>
          <td style="text-align:center;font-weight:600;">${esc(qty)}</td>
          <td>${money(unitPrice)}</td>
          <td>${money(gross)}</td>
          <td style="text-align:center;">${esc(discRate)}%</td>
          <td>${money(lineDisc)}</td>
          <td style="font-weight:700;">${money(net)}</td>
        </tr>`;
      }).join('')}
    </tbody>
  </table>`;

  const renderSectionBlocks = (blocks = []) => {
    let html = '';
    let openWarehouse = null;
    for (const block of blocks) {
      const whKey = String(block.section.warehouseId ?? block.section.warehouseName);
      if (openWarehouse !== whKey) {
        if (openWarehouse !== null) html += '</div>';
        openWarehouse = whKey;
        html += `<div class="warehouse-group"><h2>${esc(block.section.warehouseName || 'Warehouse')}${block.section.warehouseCode ? ' · ' + esc(block.section.warehouseCode) : ''}${block.warehouseContinued ? ' (Continued)' : ''}</h2>`;
      }
      const s = block.section;
      const fullItems = s.items || [];
      const gross = fullItems.reduce((sum, i) => sum + Number(i.quantity || 0) * Number(i.unitPrice || 0), 0);
      const lineNet = fullItems.reduce((sum, i) => sum + Number(i.totalPrice ?? Number(i.quantity || 0) * Number(i.unitPrice || 0)), 0);
      const billDateText = s.createdAt
        ? documentDateTime(s.createdAt)
        : documentDate(s.billDate || quotation.quotationDate || quotation.date || quotation.createdAt);
      html += `<div class="bill-block">
        <div class="bill-head">
          <div>
            <h3>${esc(s.billNumber || 'Quotation Items')}${block.billContinued ? ' (Continued)' : ''}</h3>
            <small>Billed Date: ${esc(billDateText)}</small>
          </div>
          <small>${fullItems.length} ${fullItems.length === 1 ? 'Product' : 'Products'}</small>
        </div>
        ${renderTable(block.items, block.startIdx)}
        ${block.showSummary ? `<div class="bill-summary">
          <span>Subtotal<strong>LKR ${money(gross)}</strong></span>
          <span>Line Discount<strong>LKR ${money(Math.max(0, gross - lineNet))}</strong></span>
          ${Number(s.billDiscount) > 0 ? `<span>Additional Bill Discount<strong>LKR ${money(s.billDiscount)}</strong></span>` : ''}
          ${Number(s.taxAmount) > 0 ? `<span>Tax<strong>LKR ${money(s.taxAmount)}</strong></span>` : ''}
          <span>Net Onhold Bill Total<strong>LKR ${money(s.total ?? lineNet)}</strong></span>
        </div>` : ''}
      </div>`;
    }
    if (openWarehouse !== null) html += '</div>';
    return html;
  };

  const mainHeader = `<header class="document-header">
    <div class="brand-block">
      <div class="brand-logo-badge">NBH</div>
      <div>
        <div class="brand">NBH ENTERPRISE</div>
        <div class="brand-sub">Direct Import &amp; Distribution · Customer Quotation</div>
      </div>
    </div>
    <div class="document-title">
      <h1>CUSTOMER QUOTATION</h1>
      <div class="document-number">${esc(quotationNumber)}</div>
      <div class="doc-badge-row">
        <span class="status-badge status-badge-${statusTone}"><span class="status-dot"></span>${esc(status)}</span>
      </div>
    </div>
  </header>`;

  const continuationHeader = () => `<header class="continuation-header">
    <div class="continuation-brand">
      <div class="brand-logo-badge">NBH</div>
      <div>
        <div class="brand">NBH ENTERPRISE</div>
        <div class="brand-sub">Customer Quotation · ${esc(quotationNumber)}</div>
      </div>
    </div>
    <div class="continuation-meta">
      <div class="continuation-customer">${esc(customerName)}</div>
      <div class="continuation-date">${esc(quotationDateStr)}</div>
    </div>
  </header>`;

  const upperGrid = `<div class="upper-grid">
    <div class="upper-left">
      <div class="document-meta">
        <div class="meta-card meta-customer">
          <span class="meta-label">Customer Details</span>
          <div class="meta-value">${esc(customerName)}</div>
          ${customerCode ? `<div class="meta-sub">Code: <strong>${esc(customerCode)}</strong></div>` : ''}
          ${customerAddress ? `<div class="meta-address-val">${esc(customerAddress)}</div>` : ''}
          ${customerPhone ? `<div class="meta-sub">Phone: <strong>${esc(customerPhone)}</strong></div>` : ''}
          ${customerEmail ? `<div class="meta-sub">Email: <strong>${esc(customerEmail)}</strong></div>` : ''}
          ${deliveryRoute ? `<div class="meta-sub">Route: <strong>${esc(deliveryRoute)}</strong></div>` : ''}
        </div>
        <div class="meta-card meta-staff">
          <span class="meta-label">Quotation Details</span>
          <div class="meta-sub">Quotation Date: <strong>${esc(quotationDateStr)}</strong></div>
          ${quotation.validUntil ? `<div class="meta-sub">Valid Until: <strong style="${isExpired ? 'color:#dc2626;' : ''}">${esc(validUntilStr)}${isExpired ? ' (Expired)' : ''}</strong></div>` : ''}
          <div class="meta-sub">Prepared By: <strong>${esc(preparedBy)}</strong></div>
          ${warehousesText ? `<div class="meta-sub">Warehouse: <strong>${esc(warehousesText)}</strong></div>` : ''}
          ${sourceHeldNumbers.length > 0 ? `<div class="meta-sub">Source Bills: <strong>${esc(sourceHeldNumbers.join(', '))}</strong></div>` : ''}
          ${convertedRef ? `<div class="meta-sub">Commercial Invoice: <strong>${esc(convertedRef)}</strong></div>` : ''}
          ${quotation.status === 'CANCELLED' && cancelReason ? `<div class="meta-sub" style="color:#b91c1c;">Cancellation: <strong>${esc(cancelReason)}</strong></div>` : ''}
        </div>
        <div class="meta-card meta-payment">
          <span class="meta-label">Quotation Value</span>
          <div class="invoice-payable">
            Total Estimated Amount: <strong>LKR ${money(total)}</strong>
          </div>
          <div class="meta-sub payment-detail-line">
            <span>${hasWarehouseSections ? `Onhold Bills (${sourceHeldNumbers.length}):` : 'Subtotal:'}</span>
            <strong>LKR ${money(hasWarehouseSections ? sourceTotal : subtotal)}</strong>
          </div>
          ${(hasWarehouseSections ? overallDiscount : discount) > 0 ? `<div class="meta-sub payment-detail-line"><span>Discount${Number(quotation.discountPercent || 0) > 0 ? ` (${Number(quotation.discountPercent)}%)` : ''}:</span><strong style="color:#e11d48;">- LKR ${money(hasWarehouseSections ? overallDiscount : discount)}</strong></div>` : ''}
          ${!hasWarehouseSections && tax > 0 ? `<div class="meta-sub payment-detail-line"><span>Tax:</span><strong>+ LKR ${money(tax)}</strong></div>` : ''}
        </div>
      </div>
      ${remarksTerms ? `<div class="remarks"><strong>Remarks / Terms</strong>${esc(remarksTerms)}</div>` : ''}
    </div>
  </div>`;

  const bottomCards = `<div class="bottom">
    <div class="bottom-left-col">
      <div class="card commercial-notice-card">
        <div class="notice-thankyou">Thank you for your business!</div>
        <div class="notice-line">
          <span class="notice-tag">${quotation.validUntil ? 'Quotation Validity' : 'Quotation Note'}</span>
          <span class="notice-text">${quotation.validUntil ? 'Prices and terms quoted above are valid until the specified expiry date. Subject to product availability upon order confirmation.' : 'This quotation lists the warehouse-reviewed onhold bills prepared for this customer prior to final invoicing.'}</span>
        </div>
        <div class="notice-line">
          <span class="notice-tag">Order Confirmation</span>
          <span class="notice-text">To confirm this quotation, call our sales hotline: <b>+94 77 123 4567</b> / <b>+94 11 289 4400</b></span>
        </div>
      </div>
    </div>
    <div class="card">
      ${hasWarehouseSections
        ? `<div class="sum-row"><span>Onhold Bills Total (${sourceHeldNumbers.length})</span><strong>LKR ${money(sourceTotal)}</strong></div>
           ${overallDiscount > 0 ? `<div class="sum-row discount-overall"><span>Overall Discount${Number(quotation.discountPercent || 0) > 0 ? ` (${Number(quotation.discountPercent)}%)` : ''}</span><strong>- LKR ${money(overallDiscount)}</strong></div>` : ''}`
        : `<div class="sum-row"><span>Quotation Subtotal</span><strong>LKR ${money(subtotal)}</strong></div>
           ${discount > 0 ? `<div class="sum-row discount-overall"><span>Discount${Number(quotation.discountPercent || 0) > 0 ? ` (${Number(quotation.discountPercent)}%)` : ''}</span><strong>- LKR ${money(discount)}</strong></div>` : ''}
           ${tax > 0 ? `<div class="sum-row"><span>Tax</span><strong>+ LKR ${money(tax)}</strong></div>` : ''}`}
      <div class="sum-row net"><span>Total Quotation Amount</span><strong>LKR ${money(total)}</strong></div>
    </div>
  </div>`;

  const signatures = `<div class="signatures">
    <div class="signature-box">
      <div class="sig-space"></div>
      <div class="sig-line"></div>
      <b>Prepared / Authorized By</b>
      <small>Authorized Signature / Date</small>
    </div>
    <div class="signature-box">
      <div class="sig-space"></div>
      <div class="sig-line"></div>
      <b>Customer Acceptance</b>
      <small>Accepted / Customer Signature &amp; Stamp</small>
    </div>
  </div>`;

  const renderFooter = (pageNum, totalPages) => `<footer class="document-footer">
    <div class="footer-left">
      <strong>NBH ENTERPRISE · Commercial Customer Quotation</strong>
      <span>Official Quotation Copy · For inquiries: +94 77 123 4567</span>
    </div>
    <div class="footer-center">
      <div class="page-label">Page ${pageNum} of ${totalPages}</div>
      <span class="footer-sub-label">${esc(quotationNumber)}</span>
    </div>
    <div class="footer-right">
      <strong>${esc(quotationNumber)}</strong>
      <span>Generated ${esc(documentDateTime(new Date().toISOString()))}</span>
    </div>
  </footer>`;

  let pages = [];

  if (hasWarehouseSections) {
    // Space-based pagination per Warehouse -> Onhold Bill slice so many bills under one warehouse split cleanly
    const page1Capacity = remarksTerms.length > 80 ? 18 : 20;
    const nextCapacity = 25;
    const footerReserve = 7.5;

    let currentBlocks = [];
    let currentUnits = 0;
    let currentWhKey = null;
    const seenWarehouses = new Set();

    const capacity = () => (pages.length === 0 ? page1Capacity : nextCapacity);
    const flushPage = (isLast = false) => {
      const isFirst = pages.length === 0;
      pages.push({
        pageNum: pages.length + 1,
        isFirst,
        isLast,
        blocks: currentBlocks,
        showBottomCards: isLast,
        showSignatures: isLast,
      });
      currentBlocks = [];
      currentUnits = 0;
      currentWhKey = null;
    };

    for (const section of sections) {
      const whKey = String(section.warehouseId ?? section.warehouseName);
      const secItems = section.items || [];
      let offset = 0;

      while (offset < secItems.length || (secItems.length === 0 && offset === 0)) {
        const needsWhHeader = currentWhKey !== whKey;
        const warehouseContinued = needsWhHeader && seenWarehouses.has(whKey);
        const billContinued = offset > 0;
        const overhead = (needsWhHeader ? 1.8 : 0) + 2.4;
        const remainingItems = secItems.length - offset;

        if (currentBlocks.length > 0 && currentUnits + overhead + Math.min(2, remainingItems) > capacity()) {
          flushPage(false);
          continue;
        }

        const availableForRows = Math.max(1, Math.floor(capacity() - currentUnits - overhead));
        const fitsEntireRemainder = remainingItems + 1.6 <= availableForRows;
        const take = secItems.length === 0 ? 0 : (fitsEntireRemainder ? remainingItems : Math.min(remainingItems, availableForRows));
        const slice = secItems.slice(offset, offset + take);
        const showSummary = offset + take >= secItems.length;

        currentBlocks.push({
          section,
          items: slice,
          startIdx: offset,
          warehouseContinued,
          billContinued,
          showSummary,
        });
        seenWarehouses.add(whKey);
        currentWhKey = whKey;
        currentUnits += overhead + slice.length + (showSummary ? 1.8 : 0);
        offset += take;

        if (secItems.length === 0) break;
        if (offset < secItems.length) {
          flushPage(false);
        }
      }
    }

    if (currentBlocks.length === 0) {
      flushPage(true);
    } else if (currentUnits + footerReserve <= capacity()) {
      flushPage(true);
    } else {
      flushPage(false);
      flushPage(true);
    }

    const totalP = pages.length;
    pages.forEach(p => { p.totalPages = totalP; });
  } else {
    // Legacy flat quotation layout pagination
    const singlePageMax = remarksTerms.length > 80 ? 6 : 8;

    if (totalItemCount <= singlePageMax) {
      pages = [{
        pageNum: 1,
        totalPages: 1,
        isFirst: true,
        isLast: true,
        items,
        startIdx: 0,
        showBottomCards: true,
        showSignatures: true,
      }];
    } else {
      const page1Limit = remarksTerms.length > 80 ? 10 : 12;
      const intermediateLimit = 18;
      const lastPageItemLimit = 8;

      const remaining = [...items];
      let offset = 0;

      const p1Count = Math.min(page1Limit, remaining.length);
      pages.push({
        pageNum: 1,
        isFirst: true,
        isLast: false,
        items: remaining.splice(0, p1Count),
        startIdx: offset,
        showBottomCards: false,
        showSignatures: false,
      });
      offset += p1Count;

      while (remaining.length > 0) {
        const pageNum = pages.length + 1;
        if (remaining.length <= lastPageItemLimit) {
          const count = remaining.length;
          pages.push({
            pageNum,
            isFirst: false,
            isLast: true,
            items: remaining.splice(0, count),
            startIdx: offset,
            showBottomCards: true,
            showSignatures: true,
          });
          offset += count;
          break;
        }
        let take = intermediateLimit;
        if (remaining.length - take < 3 && remaining.length > intermediateLimit) {
          take = remaining.length - lastPageItemLimit;
        }
        const chunkCount = Math.min(take, remaining.length);
        pages.push({
          pageNum,
          isFirst: false,
          isLast: false,
          items: remaining.splice(0, chunkCount),
          startIdx: offset,
          showBottomCards: false,
          showSignatures: false,
        });
        offset += chunkCount;
      }

      if (!pages[pages.length - 1].isLast) {
        pages.push({
          pageNum: pages.length + 1,
          isFirst: false,
          isLast: true,
          items: [],
          startIdx: offset,
          showBottomCards: true,
          showSignatures: true,
        });
      }

      const totalP = pages.length;
      pages.forEach(p => { p.totalPages = totalP; });
    }
  }

  const sheetsHtml = pages.map(page => {
    const bodyHtml = hasWarehouseSections
      ? (page.blocks?.length ? renderSectionBlocks(page.blocks) : '')
      : `<div class="invoiced-items-block">
          <div class="bill-head">
            <div>
              <h3>${page.isFirst ? 'QUOTATION LINE ITEMS' : 'QUOTATION LINE ITEMS (Continued)'}</h3>
              <small>${page.items.length} Products</small>
            </div>
          </div>
          ${renderTable(page.items, page.startIdx)}
        </div>`;

    return `<section>
      <div class="sheet-main">
        ${page.isFirst ? mainHeader + upperGrid : continuationHeader()}
        ${bodyHtml}
        ${page.showBottomCards ? bottomCards : ''}
      </div>
      <div class="sheet-bottom">
        ${!page.isLast ? `<div class="continuation-indicator">Continued on Page ${page.pageNum + 1} &rarr;</div>` : ''}
        ${page.showSignatures ? signatures : ''}
        ${renderFooter(page.pageNum, page.totalPages)}
      </div>
    </section>`;
  }).join('');

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(quotationNumber)}</title><style>
@page {
  size: A4 portrait;
  margin: 0;
}
* {
  box-sizing: border-box;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}
html, body {
  margin: 0;
  padding: 0;
  font: 11px/1.35 "Segoe UI", -apple-system, Arial, sans-serif;
  color: #1e293b;
  background: #fff;
}
body > section {
  width: 210mm;
  height: 296.5mm;
  min-height: 296.5mm;
  max-height: 296.5mm;
  box-sizing: border-box;
  padding: 7mm 11mm 6mm 11mm;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  background: #fff;
  position: relative;
  overflow: hidden;
  break-inside: avoid;
  page-break-inside: avoid;
  page-break-after: always;
  break-after: page;
}
body > section:last-of-type {
  page-break-after: auto;
  break-after: auto;
}
.sheet-main {
  flex: 1 1 auto;
  min-height: 0;
  display: flex;
  flex-direction: column;
  z-index: 1;
}
.sheet-bottom {
  margin-top: auto;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  width: 100%;
  z-index: 1;
}

/* ── Continuation Header (Page 2+) ── */
.continuation-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 0 0 4px;
  border-bottom: 2px solid #0284c7;
  margin-bottom: 6px;
  flex-shrink: 0;
}
.continuation-brand {
  display: flex;
  align-items: center;
  gap: 8px;
}
.continuation-brand .brand-logo-badge {
  width: 24px;
  height: 24px;
  font-size: 10px;
  border-radius: 4px;
  background: #0284c7;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
}
.continuation-brand .brand {
  font-size: 13px;
  font-weight: 800;
  color: #0f172a;
}
.continuation-brand .brand-sub {
  font-size: 8.5px;
  color: #64748b;
}
.continuation-meta {
  text-align: right;
}
.continuation-customer {
  font-size: 11px;
  font-weight: 700;
  color: #0f172a;
}
.continuation-date {
  font-size: 8.5px;
  color: #64748b;
}

/* ── Document Header (matches invoicePrint.js) ── */
.document-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; padding: 0 0 4px; border-bottom: 2px solid #0284c7; margin-bottom: 4px; }
.brand-block { display: flex; align-items: center; gap: 10px; min-width: 0; }
.brand-logo-badge { width: 34px; height: 34px; flex-shrink: 0; background: #0284c7; color: #fff; border-radius: 5px; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 13px; letter-spacing: 0.02em; }
.brand { font-size: 17px; line-height: 1.15; font-weight: 800; letter-spacing: 0.02em; color: #0f172a; }
.brand-sub { font-size: 9px; color: #64748b; margin-top: 1px; font-weight: 500; }
.document-title { text-align: right; max-width: 48%; }
h1 { font-size: 20px; line-height: 1.15; margin: 0 0 1px; font-weight: 800; letter-spacing: -0.02em; color: #0369a1; }
.document-number { font-size: 13.5px; font-weight: 800; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; color: #0f172a; }
.doc-badge-row { margin-top: 2px; }
.status-badge { display: inline-flex; align-items: center; gap: 4px; font-size: 8.5px; font-weight: 700; padding: 1px 7px; border-radius: 4px; text-transform: uppercase; letter-spacing: 0.04em; border: 1px solid transparent; }
.status-badge-pending { background: #fef3c7; color: #a16207; border-color: #fde68a; }
.status-badge-success { background: #dcfce7; color: #15803d; border-color: #bbf7d0; }
.status-badge-cancelled { background: #fff1f2; color: #be123c; border-color: #fecdd3; }
.status-badge-service { background: #dbeafe; color: #1d4ed8; border-color: #bfdbfe; }
.status-badge-neutral { background: #f1f5f9; color: #64748b; border-color: #e2e8f0; }
.status-dot { width: 4px; height: 4px; border-radius: 50%; background: currentColor; }

/* ── Upper Grid (3 Columns, matches invoicePrint.js) ── */
.upper-grid { margin-bottom: 4px; }
.upper-left { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.document-meta { display: grid; grid-template-columns: 1.15fr 1.15fr 1fr; gap: 0; padding: 6px 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 5px; }
.meta-card { min-width: 0; padding: 0 10px; }
.meta-card:first-child { padding-left: 0; }
.meta-card:last-child { padding-right: 0; }
.meta-card + .meta-card { border-left: 1px solid #e2e8f0; }
.meta-customer .meta-value { font-size: 12px; font-weight: 700; color: #0f172a; }
.meta-label { display: block; font-size: 8.5px; font-weight: 700; color: #0284c7; margin-bottom: 2px; text-transform: uppercase; letter-spacing: 0.05em; }
.meta-value { font-size: 10.5px; line-height: 1.25; font-weight: 600; overflow-wrap: anywhere; }
.meta-address-val { font-size: 10px; line-height: 1.3; font-weight: 400; color: #334155; overflow-wrap: anywhere; margin-top: 1px; }
.meta-sub { font-size: 9px; color: #475569; margin-top: 1px; line-height: 1.2; }
.meta-sub strong { color: #0f172a; font-weight: 600; }
.meta-payment .invoice-payable { margin: 5px 0 8px; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 5px; background: #f0f7ff; color: #334155; font-size: 9px; line-height: 1.4; break-inside: avoid; text-align: center; }
.meta-payment .invoice-payable strong { display: block; margin-top: 3px; color: #0f172a; font-size: 17px; line-height: 1.25; font-variant-numeric: tabular-nums; }
.meta-payment .payment-detail-line { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin: 5px 0; font-size: 9px; line-height: 1.4; }
.meta-payment .payment-detail-line strong { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }

.remarks { margin-top: 3px; border: 1px solid #dbeafe; background: #f0f9ff; padding: 3px 8px; border-radius: 4px; font-size: 9.5px; line-height: 1.25; overflow-wrap: anywhere; }
.remarks strong { display: block; margin-bottom: 1px; color: #0369a1; font-size: 8.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }

/* ── Warehouse Groups & Onhold Bill Blocks (matches invoicePrint.js) ── */
h2 { margin: 5px 0 2px; padding: 3px 6px; background: #f8fafc; color: #0f172a; font-size: 11px; font-weight: 700; border-radius: 4px; border-left: 3px solid #0284c7; border-bottom: 1px solid #e2e8f0; }
.bill-block { margin-bottom: 4px; }
.bill-head { display: flex; flex-wrap: wrap; gap: 4px 10px; justify-content: space-between; align-items: center; margin: 3px 0 2px; }
.bill-head h3 { margin: 0; font-size: 11px; font-weight: 700; color: #0f172a; }
.bill-head small { color: #64748b; font-size: 9px; }

.lines { width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 3px; border: 1px solid #cbd5e1; }
.lines thead { display: table-header-group; }
.lines th { background: #f1f5f9; color: #1e293b; font-size: 9px; font-weight: 700; padding: 3.5px 5px; border: 1px solid #cbd5e1; border-bottom: 2px solid #0284c7; text-transform: uppercase; letter-spacing: 0.04em; }
.lines th, .lines td { overflow-wrap: anywhere; }
.lines td:nth-child(n+4) { text-align: right; }
.lines td { padding: 3px 5px; border: 1px solid #e2e8f0; font-size: 10px; vertical-align: middle; font-variant-numeric: tabular-nums; }
.lines tbody tr:nth-child(even) { background: #f8fafc; }
.lines tbody tr { break-inside: avoid; page-break-inside: avoid; }
.lines td b { display: block; font-size: 10px; color: #0f172a; }
.lines td small { display: block; font-size: 8.5px; color: #64748b; font-family: monospace; }

.bill-summary { display: flex; justify-content: flex-end; align-items: center; flex-wrap: wrap; gap: 12px; margin: 3px 0 5px; font-size: 9px; color: #475569; }
.bill-summary strong { display: block; color: #0f172a; font-variant-numeric: tabular-nums; text-align: right; }

/* ── Bottom Cards ── */
.bottom { display: grid; grid-template-columns: 1fr 1.15fr; gap: 8px; margin-top: 5px; break-inside: avoid; page-break-inside: avoid; }
.bottom-left-col { display: flex; flex-direction: column; gap: 5px; }
.card { border: 1px solid #e2e8f0; background: #f8fafc; border-radius: 5px; padding: 6px 8px; }
.card strong { font-size: 10.5px; color: #0f172a; }
.sum-row { display: flex; justify-content: space-between; gap: 8px; padding: 2px 0; font-size: 9.5px; border-bottom: 1px solid #f1f5f9; }
.sum-row strong { white-space: nowrap; font-variant-numeric: tabular-nums; }
.sum-row.net { border-top: 2px solid #0284c7; border-bottom: 0; margin-top: 2px; padding-top: 3px; color: #0369a1; font-weight: 700; font-size: 11px; }
.sum-row.discount-overall > strong { color: #e11d48; }

.commercial-notice-card { padding: 5px 8px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 5px; }
.notice-thankyou { font-size: 10px; font-weight: 700; color: #0369a1; margin-bottom: 2px; }
.notice-line { font-size: 8.5px; line-height: 1.25; color: #475569; margin-top: 2px; display: flex; align-items: baseline; gap: 5px; }
.notice-tag { font-size: 7.5px; font-weight: 700; color: #0284c7; text-transform: uppercase; letter-spacing: 0.04em; background: #f0f9ff; border: 1px solid #dbeafe; border-radius: 2px; padding: 0 3px; flex-shrink: 0; }
.notice-text { flex: 1; }
.notice-text b { color: #0f172a; }

/* ── Continuation Indicator ── */
.continuation-indicator {
  text-align: right;
  font-size: 8.5px;
  font-weight: 600;
  color: #0284c7;
  font-style: italic;
  margin-bottom: 4px;
}

/* ── Signatures ── */
.signatures {
  display: flex;
  justify-content: space-between;
  gap: 32px;
  margin-top: 6px;
  margin-bottom: 1.5cm;
  break-inside: avoid;
  page-break-inside: avoid;
  flex-shrink: 0;
}
.signature-box {
  width: 44%;
  display: flex;
  flex-direction: column;
}
.sig-space {
  height: 22px;
}
.sig-line {
  border-bottom: 1.5px solid #64748b;
  margin-bottom: 3px;
}
.signature-box b {
  display: block;
  font-size: 9.5px;
  color: #0f172a;
}
.signature-box small {
  display: block;
  color: #64748b;
  font-size: 8px;
  margin-top: 1px;
}

/* ── Pinned Corporate Footer on Each Sheet ── */
.document-footer {
  border-top: 2px solid #0284c7;
  padding-top: 3px;
  font-size: 8px;
  color: #64748b;
  display: flex;
  justify-content: space-between;
  align-items: flex-end;
  gap: 14px;
  width: 100%;
  flex-shrink: 0;
  box-sizing: border-box;
}
.document-footer .footer-left strong { display: block; color: #475569; font-weight: 700; margin-bottom: 1px; font-size: 8.5px; }
.document-footer .footer-center { text-align: center; color: #475569; font-size: 8.5px; display: flex; flex-direction: column; align-items: center; gap: 1px; }
.document-footer .footer-center .page-label { font-weight: 700; font-size: 9.5px; color: #0f172a; }
.document-footer .footer-center .footer-sub-label { font-size: 7.5px; color: #64748b; font-family: monospace; }
.document-footer .footer-right { text-align: right; }
.document-footer .footer-right strong { display: block; color: #475569; font-weight: 700; margin-bottom: 1px; font-size: 8.5px; }

.print-controls { padding: 6px 12px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; text-align: right; margin-bottom: 8px; }
.print-controls button { padding: 5px 12px; margin-left: 6px; cursor: pointer; border-radius: 4px; border: 1px solid #cbd5e1; background: #fff; font-size: 10.5px; font-weight: 600; }

@media screen {
  html { background: #e2e8f0; }
  body { padding: 16px 0; background: transparent; }
  body > section {
    width: 210mm;
    height: 296.5mm;
    min-height: 296.5mm;
    max-height: 296.5mm;
    margin: 0 auto 24px auto;
    box-shadow: 0 4px 10px rgba(15, 23, 42, 0.15);
  }
}

@media print {
  @page {
    size: A4 portrait;
    margin: 0;
  }
  html, body {
    width: 210mm;
    height: auto;
    min-height: 0;
    margin: 0;
    padding: 0;
    border: 0;
    background: #fff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  body > section {
    width: 210mm;
    height: 296.5mm;
    min-height: 296.5mm;
    max-height: 296.5mm;
    padding: 7mm 11mm 6mm 11mm;
    margin: 0;
    page-break-inside: avoid;
    break-inside: avoid;
    overflow: hidden;
  }
  .print-controls {
    display: none !important;
  }
}
</style></head><body>
<div class="print-controls"><button data-print-action="print">Print Quotation</button><button data-print-action="close">Close</button></div>
${sheetsHtml}
</body></html>`;
}

export const printQuotationDocument = quotation =>
  executeA4Print(quotationPrintHtml(quotation), quotation.quotationNumber || quotation.quotationNo || 'Quotation');
