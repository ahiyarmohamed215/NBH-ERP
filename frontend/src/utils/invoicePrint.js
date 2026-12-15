import {packingValue} from './invoicePacking.js';
import {invoiceAccountSummary} from './invoiceAccountSummary.js';
import {invoiceNotes} from './invoiceNotes.js';
import {invoiceDiscounts} from './invoiceDiscounts.js';
import {invoiceReturnTotal,invoiceTotalAfterReturns,invoiceDirectReturnTotal,returnLineAmounts} from './invoiceReturns.js';
import {documentDateTime} from './documentDateTime.js';
import {executeA4Print} from './customerPrintTemplates.js';
import {invoiceDocumentStatus,invoicePaymentLabel} from './invoicePaymentDisplay.js';
import {advanceOriginLabel,outstandingOriginLabel} from './invoiceBalanceOrigin.js';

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

const fields = [['boxes', 'Box'], ['bags', 'Bag'], ['pBags', 'P. Bag'], ['othersText', 'Others']];

export function invoiceSheetsHtml(invoice) {
  const account = invoiceAccountSummary(invoice);
  const sections = invoice.warehouseSections?.length
    ? invoice.warehouseSections
    : [{
        warehouseName: invoice.warehouseName || 'Invoice Items',
        billNumber: '',
        billDate: invoice.invoiceDate,
        items: invoice.items || [],
      }];

  const hasWarehouseSections = Boolean(invoice.warehouseSections?.length);
  const groups = [...new Set(sections.map(s => String(s.warehouseId ?? s.warehouseName)))];

  const table = (items, startIdx = 0) => `<table class="lines"><thead><tr>${[
    '#',
    'Product / Code',
    'Qty',
    'Unit Price',
    'Subtotal',
    'Disc %',
    'Discount',
    'Net Total',
  ].map((label, idx) => `<th${idx === 0 ? ' style="width:4%;text-align:center;"' : idx === 1 ? ' style="width:28%;text-align:left;"' : idx === 2 || idx === 5 ? ' style="text-align:center;width:7%;"' : ' style="text-align:right;"'}>${label}</th>`).join('')}</tr></thead><tbody>${items.map((item, idx) => {
    const gross = Number(item.quantity) * Number(item.unitPrice);
    const net = Number(item.totalPrice ?? item.subtotal ?? gross);
    return `<tr>
      <td style="text-align:center;color:#64748b;">${startIdx + idx + 1}</td>
      <td><b>${esc(item.productName || item.name)}</b><small>${esc(item.productSku || item.code || '')}</small></td>
      <td style="text-align:center;font-weight:600;">${esc(item.quantity)}</td>
      <td>${money(item.unitPrice)}</td>
      <td>${money(gross)}</td>
      <td style="text-align:center;">${esc(item.discountRate || 0)}%</td>
      <td>${money(gross - net)}</td>
      <td style="font-weight:700;">${money(net)}</td>
    </tr>`;
  }).join('')}</tbody></table>`;

  const discounts = invoiceDiscounts(invoice);
  const row = (label, value, net = false, tone = '', discount = null) =>
    `<div class="sum-row${net ? ' net' : ''}${tone ? ' ' + tone : ''}"><span>${label}${discount?.percentage ? ` (${esc(discount.percentage)})` : ''}</span><strong>LKR ${money(value)}</strong></div>`;

  const appliedReturns = invoice.appliedSalesReturns || [];
  const directReturns = invoiceDirectReturnTotal(invoice);
  const returnTotal = invoiceReturnTotal(invoice);
  const netInvoiceTotal = Math.max(0, invoiceTotalAfterReturns(invoice));

  const salesReturns = `<section class="sales-returns${appliedReturns.length ? '' : ' sales-returns-empty'}">
    <div class="sales-returns-head">
      <h2>Sales Returns</h2>
      <span class="${appliedReturns.length ? 'returns-badge-applied' : 'returns-badge-none'}">${appliedReturns.length ? `${appliedReturns.length} Return${appliedReturns.length > 1 ? 's' : ''} Applied · Deducted Below` : directReturns > 0 ? 'Deducted from this invoice' : 'None applied'}</span>
    </div>
    ${
      appliedReturns.length
        ? appliedReturns
            .map(
              ret => `<article class="return-entry">
                <div class="bill-head return-reference-bar">
                  <h3>${esc(ret.returnNumber)}</h3>
                  <span class="credit-note-badge">Credit Note: <b>${esc(ret.creditNoteNumber)}</b></span>
                </div>
                ${
                  ret.items?.length
                    ? `<table class="lines sales-returns-table">
                        <thead>
                          <tr>
                            <th style="width:34%;text-align:left;">Product / Code</th>
                            <th style="width:8%;text-align:center;">Qty</th>
                            <th style="width:11%;text-align:right;">Unit Price</th>
                            <th style="width:11%;text-align:right;">Subtotal</th>
                            <th style="width:11%;text-align:right;">Discount</th>
                            <th style="width:11%;text-align:right;">Tax / Rounding</th>
                            <th style="width:14%;text-align:right;">Return Line Total</th>
                          </tr>
                        </thead>
                        <tbody>${ret.items
                          .map(item => {
                            const a = returnLineAmounts(item);
                            return `<tr><td><b>${esc(item.productName)}</b><small>${esc(item.productSku)}</small></td><td>${esc(
                              item.quantity
                            )}</td><td>${money(item.unitPrice)}</td><td>${money(a.gross)}</td><td>${money(
                              a.discount
                            )}</td><td>${money(a.tax)}</td><td>${money(a.total)}</td></tr>`;
                          })
                          .join('')}</tbody>
                      </table>`
                    : ''
                }
                <div class="returns-totals return-subtotal-card">
                  ${row('Return Total', ret.totalAmount ?? ret.amount)}
                  ${row('Applied to This Invoice', ret.amount)}
                </div>
              </article>`
            )
            .join('')
        : directReturns > 0 ? `<p>Returns deducted from this invoice: ${money(directReturns)}</p>` : '<p class="muted">No sales returns applied to this invoice.</p>'
    }
    <div class="returns-totals returns-overall-deduction"${appliedReturns.length ? '' : ' style="display:none;"'}>
      ${row('Total Sales Return Deduction', returnTotal)}
    </div>
  </section>`;

  const notes = invoiceNotes(invoice);
  const sourceTotal = sections.reduce((sum, s) => sum + Number(s.total || 0), 0);

  const customerName = invoice.customerName || invoice.customer?.name || 'Walk-in Customer';
  const customerCode = invoice.customerCode || invoice.customer?.customerCode || invoice.customer?.code || '';
  const customerAddress = invoice.customerAddress || invoice.customer?.address || invoice.address || '';
  const customerPhone = invoice.customerPhone || invoice.customer?.phone || '';
  const deliveryRoute = invoice.customerDeliveryRouteName || '';

  const staffName = invoice.createdByName || invoice.createdBy || invoice.salesmanName || invoice.salesman || '—';
  const warehouses = [...new Set(sections.map(s => s.warehouseName).filter(Boolean))];
  const warehousesText = warehouses.length ? warehouses.join(', ') : (invoice.warehouseName || '');
  const deliveryTrip = invoice.deliveryNumber || invoice.odnNumber || '';

  const generatedReferences = String(notes || '').match(/^Held bills:[ \t]*([^\r\n\[]*)/i);
  const billNumbers = [...new Set([
    ...(invoice.sourceHeldNumbers || []),
    ...(invoice.sourceHeldBills || []).map(b => b.number),
    ...sections.map(s => s.billNumber),
  ].filter(Boolean))];
  const references = billNumbers.length ? billNumbers.join(', ') : generatedReferences?.[1]?.trim() || '';

  const docStatus = invoiceDocumentStatus({...invoice, status: invoice.status || 'CREATED'});
  const statusTone = (docStatus === 'CANCELLED' || docStatus === 'VOIDED')
    ? 'cancelled'
    : (docStatus === 'CREATED' || docStatus === 'PAID' || docStatus === 'BILLED')
    ? 'success'
    : (docStatus === 'DRAFT' || docStatus === 'PENDING' || docStatus === 'PARTIAL')
    ? 'pending'
    : 'neutral';

  const paymentMethod = invoicePaymentLabel(invoice);

  const renderWarehouseGroup = (key, customItems = null, startIdx = 0, isContinuation = false) => {
    const rows = sections.filter(s => String(s.warehouseId ?? s.warehouseName) === key);
    return `<div class="warehouse-group">
      <h2>${esc(rows[0].warehouseName || 'Warehouse')}${rows[0].warehouseCode ? ' · ' + esc(rows[0].warehouseCode) : ''}${isContinuation ? ' (Continued)' : ''}</h2>
      ${rows.map(s => {
        const lineItems = customItems || s.items;
        const gross = lineItems.reduce((sum, i) => sum + Number(i.quantity) * Number(i.unitPrice), 0);
        const lineNet = lineItems.reduce((sum, i) => sum + Number(i.totalPrice ?? Number(i.quantity) * Number(i.unitPrice)), 0);
        return `<div class="bill-block">
          <div class="bill-head">
            <div>
              <h3>${esc(s.billNumber || 'Invoice Items')}</h3>
              <small>Billed Date: ${esc(documentDateTime(s.createdAt || s.billDate || invoice.createdAt || invoice.invoiceDate))}</small>
            </div>
            <small>${lineItems.length} Products</small>
          </div>
          ${table(lineItems, startIdx)}
          ${(!customItems || customItems === s.items) ? `<div class="bill-summary">
            ${s.packing || s.billPacking ? `<span class="bill-packing"><b>Packing Count:</b> ${fields.map(([k, lbl]) => `${lbl} <b>${esc(packingValue((s.packing || s.billPacking),k))}</b>`).join(' · ')}</span>` : ''}
            <span>Subtotal<strong>LKR ${money(gross)}</strong></span>
            <span>Line Discount<strong>LKR ${money(gross - lineNet)}</strong></span>
            ${Number(s.billDiscount) > 0 ? `<span>Additional Bill Discount<strong>LKR ${money(s.billDiscount)}</strong></span>` : ''}
            ${Number(s.taxAmount) > 0 ? `<span>Tax<strong>LKR ${money(s.taxAmount)}</strong></span>` : ''}
            <span>Net Onhold Bill Total<strong>LKR ${money(s.total ?? lineNet)}</strong></span>
          </div>` : ''}
        </div>`;
      }).join('')}
    </div>`;
  };

  const renderSingleItems = (items, startIdx = 0, isContinuation = false) => `<div class="invoiced-items-block">
    <div class="bill-head">
      <div>
        <h3>${isContinuation ? 'INVOICED LINE ITEMS (Continued)' : 'INVOICED LINE ITEMS'}</h3>
        <small>${items.length} Products</small>
      </div>
    </div>
    ${(!isContinuation && invoice.packing) ? `<p class="bill-packing" style="display:inline-block;margin:3px 0 6px;"><b>Packing Count:</b> ${fields.map(([k, lbl]) => `${lbl} <b>${esc(packingValue(invoice.packing,k))}</b>`).join(' · ')}</p>` : ''}
    ${(!isContinuation && invoice.sourceHeldBills?.length > 0) ? `<p style="margin:2px 0 6px;font-size:9.5px;color:#475569;">Merged held bills: ${esc(invoice.sourceHeldBills.map(b => b.number).join(', '))}</p>` : (!isContinuation && invoice.sourceHeldNumbers?.length > 0 ? `<p style="margin:2px 0 6px;font-size:9.5px;color:#475569;">Merged held bills: ${esc(invoice.sourceHeldNumbers.join(', '))}</p>` : '')}
    ${table(items, startIdx)}
  </div>`;

  const mainHeader = `<header class="document-header">
    <div class="brand-block">
      <div class="brand-logo-badge">NBH</div>
      <div>
        <div class="brand">NBH ENTERPRISE</div>
        <div class="brand-sub">Direct Import &amp; Distribution · Commercial Invoice</div>
      </div>
    </div>
    <div class="document-title">
      <h1>SALES INVOICE</h1>
      <div class="document-number">${esc(invoice.invoiceNumber)}</div>
      <div class="doc-badge-row">
        <span class="status-badge status-badge-${statusTone}"><span class="status-dot"></span>${esc(docStatus)}</span>
      </div>
    </div>
  </header>`;

  const continuationHeader = pageNum => `<header class="continuation-header">
    <div class="continuation-brand">
      <div class="brand-logo-badge">NBH</div>
      <div>
        <div class="brand">NBH ENTERPRISE</div>
        <div class="brand-sub">Commercial Invoice · ${esc(invoice.invoiceNumber)}</div>
      </div>
    </div>
    <div class="continuation-meta">
      <div class="continuation-customer">${esc(customerName)}</div>
      <div class="continuation-date">${esc(documentDateTime(invoice.createdAt || invoice.invoiceDate))}</div>
    </div>
  </header>`;

  const carriedOutstandings = (invoice.carriedOutstandings || []).filter(e => Number(e.amount ?? e.currentRemaining ?? 0) > 0);
  const carriedOutstandingTotal = carriedOutstandings.reduce((sum, e) => sum + Number(e.amount ?? e.currentRemaining ?? 0), 0);
  const displayCarryOutstanding = account.carryOutstanding > 0 ? account.carryOutstanding : (account.carryAdvance > 0 ? 0 : carriedOutstandingTotal);
  const carriedAdvances = (invoice.carriedAdvances || []).filter(e => Number(e.amount ?? e.currentRemaining ?? 0) > 0 || account.advanceApplied > 0);
  const carriedAdvanceTotal = carriedAdvances.reduce((sum, e) => sum + Number(e.amount ?? e.currentRemaining ?? 0), 0);
  const displayCarryAdvance = account.carryAdvance > 0 ? account.carryAdvance : (displayCarryOutstanding > 0 ? 0 : carriedAdvanceTotal);
  const hasCarryOrigins = displayCarryOutstanding > 0 || displayCarryAdvance > 0;
  const immutableTotalToPay = Math.max(0, netInvoiceTotal + displayCarryOutstanding - displayCarryAdvance - (!hasCarryOrigins ? account.advanceApplied : 0));
  const immutableAdvanceRemaining = Math.max(0, displayCarryAdvance - displayCarryOutstanding - netInvoiceTotal);
  const finalBalanceLabel = immutableAdvanceRemaining > 0 ? 'Advance Available' : (hasCarryOrigins ? 'Total Amount to Pay' : 'Net Invoice Total');
  const finalBalanceAmount = immutableAdvanceRemaining > 0 ? immutableAdvanceRemaining : immutableTotalToPay;
  const originLinesHtml = (showOut, showAdv, appliedOnly = false) => {
    const parts = [];
    if (showOut) {
      carriedOutstandings.forEach(e => {
        parts.push(`<div class="meta-sub payment-detail-origin"><span>${esc(outstandingOriginLabel(e))}</span><span>+ LKR ${money(e.amount ?? e.currentRemaining)}</span></div>`);
      });
    }
    if (showAdv) {
      carriedAdvances.forEach(e => {
        const val = appliedOnly ? e.amount : (e.amount ?? e.currentRemaining);
        parts.push(`<div class="meta-sub payment-detail-origin"><span>${esc(advanceOriginLabel(e))}</span><span>${appliedOnly ? '' : '− '}LKR ${money(val)}</span></div>`);
      });
    }
    return parts.join('');
  };

  const upperGrid = `<div class="upper-grid">
    <div class="upper-left">
      <div class="document-meta">
        <div class="meta-card meta-customer">
          <span class="meta-label">Customer Details</span>
          <div class="meta-value">${esc(customerName)}</div>
          ${customerCode ? `<div class="meta-sub">Code: <strong>${esc(customerCode)}</strong></div>` : ''}
          ${customerAddress ? `<div class="meta-address-val">${esc(customerAddress)}</div>` : ''}
          ${customerPhone ? `<div class="meta-sub">Phone: <strong>${esc(customerPhone)}</strong></div>` : ''}
        </div>
        <div class="meta-card meta-staff">
          <span class="meta-label">Invoice Details</span>
          <div class="meta-sub">Invoice Date: <strong>${esc(documentDateTime(invoice.createdAt || invoice.invoiceDate))}</strong></div>
          <div class="meta-sub">Prepared By: <strong>${esc(staffName)}</strong></div>
          ${warehousesText ? `<div class="meta-sub">Warehouse: <strong>${esc(warehousesText)}</strong></div>` : ''}
          ${deliveryTrip ? `<div class="meta-sub">Delivery Trip: <strong>${esc(deliveryTrip)}</strong></div>` : ''}
        </div>
        <div class="meta-card meta-payment no-payment-method">
          <span class="meta-label">Payment Details</span>
          ${finalBalanceAmount > 0 ? `<div class="invoice-payable">${finalBalanceLabel}: <strong>LKR ${money(finalBalanceAmount)}</strong></div>` : ((account.netTotal > 0 || account.paid > 0) ? `<div class="invoice-payable">Net Invoice Total: <strong>LKR ${money(account.netTotal)}</strong></div>` : '')}
          ${account.pendingReturnCredit > 0 ? `<div class="invoice-payable">Pending Return Credit: <strong>LKR ${money(account.pendingReturnCredit)}</strong></div><div class="meta-sub payment-detail-line">Remains as Return Credit after delivery</div>` : ''}
          ${displayCarryOutstanding > 0 || displayCarryAdvance > 0 ? `<div class="meta-sub payment-detail-line">Invoice Total: <strong>LKR ${money(account.netTotal)}</strong></div><div class="meta-sub payment-detail-line">${displayCarryAdvance > 0 ? 'Advance Brought Forward' : 'Previous Outstanding'}: <strong>LKR ${money(displayCarryAdvance > 0 ? displayCarryAdvance : displayCarryOutstanding)}</strong></div>` : ''}
          ${!hasCarryOrigins && account.advanceApplied > 0 ? `<div class="meta-sub payment-detail-line">Advance Applied: <strong>LKR ${money(account.advanceApplied)}</strong></div>` : ''}
        </div>
      </div>
      ${notes ? `<div class="remarks"><strong>Remarks / Notes</strong>${esc(notes)}</div>` : ''}
    </div>
  </div>`;

  const bottomCards = `<div class="bottom">
    <div class="bottom-left-col">
      <div class="card">
        <strong>Overall Packing Count</strong>
        <table class="packing">
          <thead>
            <tr>${fields.map(([, label]) => `<th>${label}</th>`).join('')}</tr>
          </thead>
          <tbody>
            <tr>${fields.map(([key]) => `<td><b>${key === 'othersText' ? esc(invoice.packing?.othersText || invoice.packing?.others || '—') : Number(invoice.packing?.[key] || 0)}</b></td>`).join('')}</tr>
          </tbody>
        </table>
      </div>
      <div class="card commercial-notice-card">
        <div class="notice-thankyou">Thank you for your business!</div>
        <div class="notice-line">
          <span class="notice-tag">Return Policy</span>
          <span class="notice-text">Returns accepted within 7 days in original condition with this invoice.</span>
        </div>
        <div class="notice-line">
          <span class="notice-tag">More Orders</span>
          <span class="notice-text">Call sales hotline: <b>+94 77 123 4567</b> / <b>+94 11 289 4400</b></span>
        </div>
      </div>
    </div>
    <div class="card">
      ${row('Onhold Bills Total', hasWarehouseSections ? sourceTotal : invoice.subtotal ?? invoice.netTotal ?? invoice.totalAmount)}
      ${row('Overall Invoice Discount', discounts.overall.amount, false, 'discount-overall', discounts.overall)}
      ${row('Cash Discount', discounts.cash.amount, false, 'discount-cash', discounts.cash)}
      ${row('Invoice Total Before Returns', invoice.netTotal ?? invoice.totalAmount)}
      ${row('Sales Return Deduction', returnTotal, false, 'return-deduction')}
      ${returnTotal > 0 ? row('Net Invoice Total', netInvoiceTotal) : (displayCarryOutstanding > 0 || displayCarryAdvance > 0 ? row('Invoice Total', netInvoiceTotal) : '')}
      ${!hasCarryOrigins && account.advanceApplied > 0 ? `${row('Advance Applied', account.advanceApplied)}${originLinesHtml(false, true, true)}` : ''}
      ${displayCarryAdvance > 0 || displayCarryOutstanding > 0 ? `${originLinesHtml(true, true)}${row(displayCarryAdvance > 0 ? 'Total Advance Brought Forward' : 'Total Previous Outstanding', displayCarryAdvance > 0 ? displayCarryAdvance : displayCarryOutstanding)}` : ''}
      ${account.pendingReturnCredit > 0 ? row('Pending Return Credit (On Delivery)', account.pendingReturnCredit, true) : ''}
      ${hasCarryOrigins && finalBalanceAmount > 0 ? row(finalBalanceLabel, finalBalanceAmount, true) : ''}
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
      <small>Received in Good Condition / Signature &amp; Stamp</small>
    </div>
  </div>`;

  const endOfInvoiceWatermark = `<div class="end-of-invoice-watermark" aria-hidden="true">
    <div class="watermark-rule"></div>
    <div class="watermark-stamp">
      <span class="watermark-star">✦</span>
      <span class="watermark-text">END OF INVOICE</span>
      <span class="watermark-star">✦</span>
    </div>
    <div class="watermark-rule"></div>
  </div>`;

  const renderFooter = (pageNum, totalPages) => `<footer class="document-footer">
    <div class="footer-left">
      <strong>NBH ENTERPRISE · Commercial Sales Invoice</strong>
      <span>Official Customer Copy · For orders &amp; inquiries: +94 77 123 4567</span>
    </div>
    <div class="footer-center">
      <div class="page-label">Page ${pageNum} of ${totalPages}</div>
      <span class="footer-sub-label">${esc(invoice.invoiceNumber)}</span>
    </div>
    <div class="footer-right">
      <strong>${esc(invoice.invoiceNumber)}</strong>
      <span>Generated ${esc(documentDateTime(new Date().toISOString()))}</span>
    </div>
  </footer>`;

  const allItems = sections.flatMap(s => s.items || []);
  const totalItemCount = allItems.length;
  const returnItemsCount = appliedReturns.reduce((sum, r) => sum + (r.items?.length || 0), 0);
  const hasReturns = returnItemsCount > 0 || returnTotal > 0 || directReturns > 0;
  const carryOriginCount = (hasCarryOrigins ? carriedOutstandings.length + carriedAdvances.length : 0) + (account.advanceApplied > 0 && !hasCarryOrigins ? carriedAdvances.length : 0);
  const carryPenalty = carryOriginCount > 0 ? Math.ceil((carryOriginCount + 1) / 2) : 0;

  // Space-based pagination calculation:
  // Single-page limit: Fits on 1 page if items <= 4 (or <= 3 if returns/long notes exist), reduced when carried origin lines exist.
  const singlePageMax = Math.max(1, (hasReturns ? 2 : (notes?.length > 70 ? 3 : 4)) - carryPenalty);

  let pages = [];

  if (!hasWarehouseSections) {
    if (totalItemCount <= singlePageMax) {
      // 1 Page is enough
      pages = [{
        pageNum: 1,
        totalPages: 1,
        isFirst: true,
        isLast: true,
        items: allItems,
        startIdx: 0,
        showUpperGrid: true,
        showSalesReturns: true,
        showBottomCards: true,
        showNotes: true,
        showSignatures: true,
      }];
    } else {
      // Multi-page needed:
      // Page 1 has upperGrid, fills up to ~0.5 inch above the footer (~19 items).
      const page1Limit = notes?.length > 70 ? 17 : 19;
      // Continuation pages without totals fill up to ~0.5 inch above the footer (~24 items).
      const intermediateLimit = 24;
      // Last page with totals, returns, signatures, and watermark can hold ~6 items.
      const lastPageItemLimit = Math.max(1, (hasReturns ? 4 : 6) - carryPenalty);

      let remaining = [...allItems];
      let offset = 0;

      // Page 1:
      const p1Count = Math.min(page1Limit, remaining.length);
      const p1Items = remaining.splice(0, p1Count);
      pages.push({
        pageNum: 1,
        isFirst: true,
        isLast: false,
        items: p1Items,
        startIdx: offset,
        showUpperGrid: true,
        showSalesReturns: false,
        showBottomCards: false,
        showNotes: false,
        showSignatures: false,
      });
      offset += p1Count;

      while (remaining.length > 0) {
        const pageNum = pages.length + 1;
        if (remaining.length <= lastPageItemLimit) {
          // Fits on final page with totals & signatures
          const count = remaining.length;
          pages.push({
            pageNum,
            isFirst: false,
            isLast: true,
            items: remaining.splice(0, count),
            startIdx: offset,
            showUpperGrid: false,
            showSalesReturns: true,
            showBottomCards: true,
            showNotes: true,
            showSignatures: true,
          });
          offset += count;
          break;
        } else {
          // Fill an intermediate page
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
            showUpperGrid: false,
            showSalesReturns: false,
            showBottomCards: false,
            showNotes: false,
            showSignatures: false,
          });
          offset += chunkCount;
        }
      }

      // If the last page was an intermediate page, add a clean final summary page
      if (!pages[pages.length - 1].isLast) {
        pages.push({
          pageNum: pages.length + 1,
          isFirst: false,
          isLast: true,
          items: [],
          startIdx: offset,
          showUpperGrid: false,
          showSalesReturns: true,
          showBottomCards: true,
          showNotes: true,
          showSignatures: true,
        });
      }

      const totalP = pages.length;
      pages.forEach(p => { p.totalPages = totalP; });
    }
  } else {
    // Warehouse sections:
    if (totalItemCount <= singlePageMax && groups.length <= 2) {
      pages = [{
        pageNum: 1,
        totalPages: 1,
        isFirst: true,
        isLast: true,
        warehouseGroups: groups,
        showUpperGrid: true,
        showSalesReturns: true,
        showBottomCards: true,
        showNotes: true,
        showSignatures: true,
      }];
    } else {
      // Chunk warehouse groups based on available space up to the footer:
      const pList = [];
      let curGroupKeys = [];
      let curUnits = 0;

      for (let i = 0; i < groups.length; i++) {
        const gKey = groups[i];
        const gRows = sections.filter(s => String(s.warehouseId ?? s.warehouseName) === gKey);
        const gCount = gRows.reduce((sum, r) => sum + (r.items?.length || 0), 0);
        const gUnits = gCount + 1.5;

        const isP1 = pList.length === 0;
        const pageLimit = isP1 ? (notes?.length > 70 ? 17 : 19) : 24;

        if (curGroupKeys.length > 0 && (curUnits + gUnits > pageLimit)) {
          pList.push({
            pageNum: pList.length + 1,
            isFirst: isP1,
            isLast: false,
            warehouseGroups: curGroupKeys,
            showUpperGrid: isP1,
            showSalesReturns: false,
            showBottomCards: false,
            showNotes: false,
            showSignatures: false,
          });
          curGroupKeys = [gKey];
          curUnits = gUnits;
        } else {
          curGroupKeys.push(gKey);
          curUnits += gUnits;
        }
      }

      if (curGroupKeys.length > 0) {
        const isP1 = pList.length === 0;
        const lastLimit = isP1 ? singlePageMax : Math.max(1, 6 - carryPenalty);
        const curItemCount = curGroupKeys.reduce((sum, gKey) => {
          const gRows = sections.filter(s => String(s.warehouseId ?? s.warehouseName) === gKey);
          return sum + gRows.reduce((sSum, r) => sSum + (r.items?.length || 0), 0);
        }, 0);
        if (curItemCount <= lastLimit) {
          pList.push({
            pageNum: pList.length + 1,
            isFirst: isP1,
            isLast: true,
            warehouseGroups: curGroupKeys,
            showUpperGrid: isP1,
            showSalesReturns: true,
            showBottomCards: true,
            showNotes: true,
            showSignatures: true,
          });
        } else {
          pList.push({
            pageNum: pList.length + 1,
            isFirst: isP1,
            isLast: false,
            warehouseGroups: curGroupKeys,
            showUpperGrid: isP1,
            showSalesReturns: false,
            showBottomCards: false,
            showNotes: false,
            showSignatures: false,
          });
          pList.push({
            pageNum: pList.length + 1,
            isFirst: false,
            isLast: true,
            warehouseGroups: [],
            showUpperGrid: false,
            showSalesReturns: true,
            showBottomCards: true,
            showNotes: true,
            showSignatures: true,
          });
        }
      }

      const totalP = pList.length;
      pList.forEach(p => { p.totalPages = totalP; });
      pages = pList;
    }
  }

  return pages.map(page => {
    let contentHtml = '';

    if (hasWarehouseSections) {
      if (page.warehouseGroups?.length > 0) {
        contentHtml = page.warehouseGroups.map(gKey => renderWarehouseGroup(gKey)).join('');
      }
    } else {
      if (page.items?.length > 0) {
        contentHtml = renderSingleItems(page.items, page.startIdx, !page.isFirst);
      }
    }

    return `<section>
      <div class="invoice-sheet-watermark" aria-hidden="true">NBH ENTERPRISE</div>
      <div class="sheet-main">
        ${page.isFirst ? mainHeader + upperGrid : continuationHeader(page.pageNum)}
        ${contentHtml}
        ${page.showSalesReturns ? salesReturns : ''}
        ${page.showBottomCards ? bottomCards : ''}
        ${page.showNotes && notes ? `<p class="document-notes"><span>Notes</span> ${esc(notes)}</p>` : ''}
        ${page.showSignatures ? signatures : ''}
        ${page.isLast ? endOfInvoiceWatermark : ''}
      </div>
      <div class="sheet-bottom">
        ${renderFooter(page.pageNum, page.totalPages)}
      </div>
    </section>`;
  }).join('');
}

function wrapInvoicePrintHtml(sheetsHtml, title = 'Sales Invoice', buttonLabel = 'Print Invoice') {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>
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
.invoice-sheet-watermark {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%) rotate(-30deg);
  font-size: 70px;
  font-weight: 900;
  color: rgba(2, 132, 199, 0.032);
  letter-spacing: 0.18em;
  text-transform: uppercase;
  pointer-events: none;
  z-index: 0;
  white-space: nowrap;
  user-select: none;
}
.sheet-main {
  flex: 1 1 auto;
  min-height: 0;
  padding-bottom: 5mm;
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
  background: #fff;
  padding-top: 7mm;
  position: relative;
  z-index: 2;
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

/* ── Warehouse Review Style Document Header ── */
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
.status-badge-neutral { background: #f1f5f9; color: #64748b; border-color: #e2e8f0; }
.status-dot { width: 4px; height: 4px; border-radius: 50%; background: currentColor; }

/* ── Popup-View Style ONE ROW Details Banner ── */
.upper-grid { margin-bottom: 4px; }
.upper-left { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.document-meta { display: grid; grid-template-columns: 1.15fr 1.15fr 1fr; gap: 0; padding: 6px 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 5px; }
.meta-card { min-width: 0; padding: 0 10px; }
.meta-card:first-child { padding-left: 0; }
.meta-payment .invoice-payable { margin: 5px 0 8px; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 5px; background: #f0f7ff; color: #334155; font-size: 9px; line-height: 1.4; break-inside: avoid; }
.meta-payment .invoice-payable strong { display: block; margin-top: 3px; color: #0f172a; font-size: 17px; line-height: 1.25; font-variant-numeric: tabular-nums; }
.meta-payment .payment-detail-line { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin: 5px 0; font-size: 9px; line-height: 1.4; }
.meta-payment .payment-detail-line strong { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.payment-detail-origin { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; margin: 2px 0; padding-left: 8px; font-size: 8px; line-height: 1.35; color: #64748b; }
.meta-payment .payment-method { display: inline-block; margin-top: 7px; padding: 3px 7px; border: 1px solid #0284c7; border-radius: 4px; color: #0369a1; font-size: 9px; line-height: 1.3; }
.meta-payment.no-payment-method .invoice-payable { text-align: center; padding: 10px; }

.meta-card:last-child { padding-right: 0; }
.meta-card + .meta-card { border-left: 1px solid #e2e8f0; }
.meta-customer .meta-value { font-size: 12px; font-weight: 700; color: #0f172a; }
.meta-label { display: block; font-size: 8.5px; font-weight: 700; color: #0284c7; margin-bottom: 2px; text-transform: uppercase; letter-spacing: 0.05em; }
.meta-value { font-size: 10.5px; line-height: 1.25; font-weight: 600; overflow-wrap: anywhere; }
.meta-address-val { font-size: 10px; line-height: 1.3; font-weight: 400; color: #334155; overflow-wrap: anywhere; margin-top: 1px; }
.meta-sub { font-size: 9px; color: #475569; margin-top: 1px; line-height: 1.2; }
.meta-sub strong { color: #0f172a; font-weight: 600; }
.remarks { margin-top: 3px; border: 1px solid #dbeafe; background: #f0f9ff; padding: 3px 8px; border-radius: 4px; font-size: 9.5px; line-height: 1.25; overflow-wrap: anywhere; }
.remarks strong { display: block; margin-bottom: 1px; color: #0369a1; font-size: 8.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; }

/* ── Body: Warehouse Groups & Line Items ── */
h2 { margin: 4px 0 2px; padding: 3px 6px; background: #f8fafc; color: #0f172a; font-size: 11px; font-weight: 700; border-radius: 4px; border-left: 3px solid #0284c7; border-bottom: 1px solid #e2e8f0; }
h3 { margin: 0; font-size: 11px; font-weight: 700; color: #0f172a; }
.bill-head { display: flex; flex-wrap: wrap; gap: 4px 10px; justify-content: space-between; align-items: center; margin: 3px 0 2px; }
.bill-head small { color: #64748b; font-size: 9px; }

/* Crisp corporate table headers with clear contrast */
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

.bill-summary { display: flex; justify-content: flex-end; align-items: center; flex-wrap: wrap; gap: 10px; margin: 3px 0 4px; font-size: 9px; }
.bill-summary strong { display: block; color: #0f172a; font-variant-numeric: tabular-nums; }
.bill-packing { margin-right: auto; padding: 1.5px 5px; border: 1px solid #dbeafe; border-radius: 3px; background: #f0f9ff; color: #0284c7; font-size: 9px; }
.bill-packing b { color: #0369a1; }

/* Sales return credit */
.sales-returns {
  margin-top: 5px;
  margin-bottom: 4px;
  border: 1px solid #fecaca;
  border-left: 3px solid #e57373;
  border-radius: 5px;
  background: #ffffff;
  min-width: 0;
  width: 100%;
  break-inside: auto;
  page-break-inside: auto;
}
.sales-returns.sales-returns-empty {
  background: #fff7f7;
  border: 1px solid #e2e8f0;
  border-left: 2.5px solid #94a3b8;
  margin-top: 3px;
  margin-bottom: 3px;
  padding: 3px 8px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.sales-returns.sales-returns-empty .sales-returns-head {
  padding: 0;
  background: transparent;
  border: none;
  display: flex;
  align-items: center;
  gap: 6px;
}
.sales-returns.sales-returns-empty p.muted {
  margin: 0;
  padding: 0;
  font-size: 9px;
  color: #64748b;
}

.sales-returns-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  padding: 3.5px 8px;
  background: #fff1f2;
  border-bottom: 1px solid #fecdd3;
}
.sales-returns-head h2 {
  margin: 0;
  padding: 0;
  background: transparent;
  border: none;
  font-size: 10px;
  font-weight: 700;
  color: #b91c1c;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.returns-badge-applied {
  font-size: 8.5px;
  font-weight: 700;
  color: #b91c1c;
  background: #fff1f2;
  border: 1px solid #fecaca;
  border-radius: 3px;
  padding: 1px 5px;
}
.returns-badge-none {
  font-size: 8px;
  font-weight: 600;
  color: #64748b;
  background: #fff1f2;
  border: 1px solid #e2e8f0;
  border-radius: 3px;
  padding: 1px 4px;
}

.return-entry {
  padding: 4px 8px;
}
.return-entry + .return-entry {
  border-top: 1px dashed #fecaca;
}
.return-reference-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  margin: 1px 0 3px;
}
.return-reference-bar h3 {
  margin: 0;
  font-size: 10.5px;
  font-weight: 700;
  color: #991b1b;
}
.credit-note-badge {
  font-size: 9px;
  color: #475569;
  background: #fff1f2;
  border: 1px solid #fecaca;
  border-radius: 3px;
  padding: 1px 5px;
}
.credit-note-badge b {
  color: #b91c1c;
}

.sales-returns-table {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  margin-bottom: 3px;
  border: 1px solid #fecaca;
}
.sales-returns-table thead {
  display: table-header-group;
}
.sales-returns-table th {
  background: #fff1f2;
  color: #7f1d1d;
  font-size: 8.5px;
  font-weight: 700;
  padding: 3px 5px;
  border: 1px solid #fecaca;
  border-bottom: 2px solid #e57373;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.sales-returns-table td {
  padding: 3px 5px;
  border: 1px solid #e2e8f0;
  font-size: 9.5px;
  vertical-align: middle;
  font-variant-numeric: tabular-nums;
}
.sales-returns-table td:first-child {
  text-align: left;
}
.sales-returns-table td:first-child b {
  display: block;
  font-size: 10px;
  color: #0f172a;
}
.sales-returns-table td:first-child small {
  display: block;
  font-size: 8.5px;
  color: #64748b;
  font-family: monospace;
}
.sales-returns-table td:nth-child(2) {
  text-align: center;
  font-weight: 600;
}
.sales-returns-table td:nth-child(n+3) {
  text-align: right;
}
.sales-returns-table td:last-child {
  font-weight: 700;
  color: #0f172a;
}
.sales-returns-table tbody tr:nth-child(even) {
  background: #fff7f7;
}
.sales-returns-table tbody tr {
  break-inside: avoid;
  page-break-inside: avoid;
}

.return-subtotal-card {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  margin: 2px 0 1px auto;
  width: min(100%, 340px);
  flex-direction: column;
  gap: 2px;
}
.return-subtotal-card .sum-row {
  border-bottom: none;
  padding: 1px 0;
  gap: 6px;
  font-size: 9.5px;
}
.returns-overall-deduction {
  padding: 3px 8px;
  background: #fff1f2;
  border-top: 1.5px solid #e57373;
  display: flex;
  justify-content: flex-end;
}
.returns-overall-deduction .sum-row {
  border-bottom: none;
  font-weight: 700;
  color: #0f172a;
  max-width: 300px;
  width: 100%;
  font-size: 10px;
}
.returns-overall-deduction .sum-row strong {
  color: #b91c1c;
}

/* ── Totals & Packing Cards ── */
.bottom { display: grid; grid-template-columns: 1fr 1.15fr; gap: 8px; margin-top: 5px; break-inside: avoid; page-break-inside: avoid; }
.bottom-left-col { display: flex; flex-direction: column; gap: 5px; }
.card { border: 1px solid #e2e8f0; background: #f8fafc; border-radius: 5px; padding: 6px 8px; }
.card strong { font-size: 10.5px; color: #0f172a; }
.sum-row { display: flex; justify-content: space-between; gap: 8px; padding: 2px 0; font-size: 9.5px; border-bottom: 1px solid #f1f5f9; }
.sum-row strong { white-space: nowrap; font-variant-numeric: tabular-nums; }
.sum-row.net { border-top: 2px solid #0284c7; border-bottom: 0; margin-top: 2px; padding-top: 3px; color: #0369a1; font-weight: 700; font-size: 11px; }
.sum-row.discount-overall > strong { color: #6d28d9; }
.sum-row.discount-cash > strong { color: #047857; }
.sum-row.return-deduction > strong { color: #b91c1c; }
.sum-row:is(.discount-overall,.discount-cash,.return-deduction) { padding: 2px 3px; border-radius: 3px; }

.packing { width: 100%; border-collapse: collapse; text-align: center; margin-top: 3px; border: 1px solid #e2e8f0; }
.packing th { background: #f8fafc; color: #475569; font-size: 8.5px; padding: 3px 4px; border: 1px solid #cbd5e1; font-weight: 700; text-transform: uppercase; }
.packing td { padding: 2px 4px; border: 1px solid #e2e8f0; font-size: 10px; font-variant-numeric: tabular-nums; }

/* ── Professional Commercial Notice (Left of Totals) ── */
.commercial-notice-card { padding: 5px 8px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 5px; }
.notice-thankyou { font-size: 10px; font-weight: 700; color: #0369a1; margin-bottom: 2px; }
.notice-line { font-size: 8.5px; line-height: 1.25; color: #475569; margin-top: 2px; display: flex; align-items: baseline; gap: 5px; }
.notice-tag { font-size: 7.5px; font-weight: 700; color: #0284c7; text-transform: uppercase; letter-spacing: 0.04em; background: #f0f9ff; border: 1px solid #dbeafe; border-radius: 2px; padding: 0 3px; flex-shrink: 0; }
.notice-text { flex: 1; }
.notice-text b { color: #0f172a; }

.document-notes { margin-top: 4px; padding: 4px 6px; border: 1px solid #e2e8f0; border-radius: 4px; background: #fafafa; font-size: 9.5px; break-inside: avoid; }
.document-notes span { font-weight: 700; color: #64748b; margin-right: 5px; }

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
  margin-top: 16px;
  margin-bottom: 12px;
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
  height: 38px;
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

/* ── End of Invoice Watermark Marker ── */
.end-of-invoice-watermark {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin: 18px 0 18px;
  width: 100%;
  flex-shrink: 0;
}
.watermark-rule {
  flex: 1;
  height: 1px;
  background: linear-gradient(90deg, transparent, #94a3b8, transparent);
  border-top: 1px dashed #cbd5e1;
}
.watermark-stamp {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 2.5px 16px;
  border-radius: 12px;
  background: #f8fafc;
  border: 1px solid #dbeafe;
  color: #0369a1;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  box-shadow: 0 1px 2px rgba(2, 132, 199, 0.05);
}
.watermark-star {
  color: #0284c7;
  font-size: 8px;
}
.watermark-text {
  color: #0369a1;
  font-size: 8.5px;
  font-weight: 800;
  letter-spacing: 0.14em;
}

/* ── Corporate Footer on Each Sheet (Strictly Pinned to Bottom) ── */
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

@media screen and (max-width: 600px) {
  body > section { padding: 12px; min-height: 0; }
  .document-meta, .bottom { grid-template-columns: minmax(0, 1fr); }
  .meta-card { padding: 6px 0; }
  .meta-card + .meta-card { border-left: 0; border-top: 1px solid #e2e8f0; }
  .lines th, .lines td { padding: 3px 2px; font-size: 8px; }
  .return-subtotal-card { max-width: 100%; }
  .sales-returns.sales-returns-empty { flex-wrap: wrap; }
  .document-footer { flex-wrap: wrap; }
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
<div class="print-controls"><button data-print-action="print">${esc(buttonLabel)}</button><button data-print-action="close">Close</button></div>
${sheetsHtml}
</body></html>`;
}

export const invoicePrintHtml = invoice =>
  wrapInvoicePrintHtml(invoiceSheetsHtml(invoice), invoice?.invoiceNumber || 'Sales Invoice', 'Print Invoice');

export const invoicesPrintHtml = (invoices = [], title = 'Delivery Invoices') =>
  wrapInvoicePrintHtml((invoices || []).map(invoiceSheetsHtml).join(''), title, 'Print Invoices');

export const printInvoiceDocument = invoice =>
  executeA4Print(invoicePrintHtml(invoice), invoice.invoiceNumber || 'Invoice');

export const printMultipleInvoicesDocument = (invoices = [], title = 'Delivery Invoices') =>
  executeA4Print(invoicesPrintHtml(invoices, title), title);
