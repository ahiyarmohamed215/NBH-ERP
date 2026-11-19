import { executeA4Print } from './customerPrintTemplates.js';
/**
 * Reusable A4 Enterprise Report Printing & PDF Utility
 * Standard structure for all ERP pages (Customers, Sales, Inventory, Purchasing, etc.)
 */

export function printA4Report({
  title = 'ERP System Report',
  subtitle = '',
  metaItems = [], // Array of { label: string, value: string }
  columns = [], // Array of { header: string, accessor: string | function, align?: 'left'|'center'|'right', width?: string }
  data = [], // Array of row objects
  summaryItems = [], // Array of { label: string, value: string }
  footerNote = 'NBH Enterprise Resource Planning • Confidential Business Record',
}) {
  const currentDate = new Date().toLocaleString();

  const metaHtml = metaItems.length > 0
    ? `<div class="meta-grid">
        ${metaItems.map((m) => `
          <div class="meta-item">
            <span class="meta-label">${m.label}:</span>
            <span class="meta-value">${m.value || '—'}</span>
          </div>
        `).join('')}
      </div>`
    : '';

  const tableHeaderHtml = `
    <thead>
      <tr>
        ${columns.map((col) => `
          <th style="text-align: ${col.align || 'left'}; width: ${col.width || 'auto'};">
            ${col.header}
          </th>
        `).join('')}
      </tr>
    </thead>
  `;

  const formatTableCell = (col, rawVal) => {
    if (rawVal === undefined || rawVal === null || rawVal === '') return '—';
    const str = String(rawVal).trim();
    const cleanText = str.replace(/<[^>]*>/g, '').trim();
    const upper = cleanText.toUpperCase().replace(/\s+/g, '_');

    const colHeader = String(col.header || '');
    const colAccessor = String(col.accessor || '');
    const isStatusCol = /status/i.test(colHeader) || /status/i.test(colAccessor);

    const SUCCESS_STATUSES = [
      'CREATED', 'ACTIVE', 'PAID', 'ACCEPTED', 'CONVERTED', 'APPROVED',
      'COMPLETED', 'PROCESSED', 'BILLED', 'DELIVERED', 'IN_STOCK',
      'AVAILABLE', 'SETTLED', 'SUCCESS', 'CONFIRMED'
    ];
    const PENDING_STATUSES = [
      'DRAFT', 'PENDING', 'PROCESSING', 'HELD', 'SENT_TO_WAREHOUSE',
      'YET_TO_PRINT', 'PARTIAL', 'LOW_STOCK', 'POS_ONHOLD', 'HELD_AT_POS',
      'WAREHOUSE_REVIEWED', 'ON_HOLD', 'IN_TRANSIT', 'WAITING'
    ];
    const CANCELLED_STATUSES = [
      'CANCELLED', 'CANCELED', 'VOIDED', 'REJECTED', 'EXPIRED',
      'OUT_OF_STOCK', 'UNPAID', 'OVERDUE', 'INACTIVE', 'INVOICE_CANCELLED'
    ];
    const SERVICE_STATUSES = [
      'IN_SERVICE', 'STOCK_ADJUSTED', 'CREDIT_AVAILABLE', 'RETURNED'
    ];

    const matchesKnownStatus = SUCCESS_STATUSES.includes(upper) ||
      PENDING_STATUSES.includes(upper) ||
      CANCELLED_STATUSES.includes(upper) ||
      SERVICE_STATUSES.includes(upper);

    if (isStatusCol || (matchesKnownStatus && cleanText.length <= 25)) {
      let tone = 'neutral';
      if (SUCCESS_STATUSES.includes(upper)) tone = 'success';
      else if (PENDING_STATUSES.includes(upper)) tone = 'pending';
      else if (CANCELLED_STATUSES.includes(upper)) tone = 'cancelled';
      else if (SERVICE_STATUSES.includes(upper)) tone = 'service';

      const displayLabel = cleanText.replace(/_/g, ' ');
      return `<span class="status-badge status-badge-${tone}"><span class="status-dot"></span>${displayLabel}</span>`;
    }

    return rawVal;
  };

  const tableRowsHtml = data.length > 0
    ? data.map((row, idx) => `
        <tr class="${idx % 2 === 1 ? 'even-row' : ''}">
          ${columns.map((col) => {
            let val = typeof col.accessor === 'function' ? col.accessor(row, idx) : row[col.accessor];
            val = formatTableCell(col, val);
            return `<td style="text-align: ${col.align || 'left'};">${val}</td>`;
          }).join('')}
        </tr>
      `).join('')
    : `<tr><td colspan="${columns.length}" style="text-align: center; padding: 24px; color: #64748b;">No records found</td></tr>`;

  const summaryHtml = summaryItems.length > 0
    ? `<div class="summary-container">
        ${summaryItems.map((s) => `
          <div class="summary-box">
            <span class="summary-label">${s.label}</span>
            <span class="summary-val">${s.value}</span>
          </div>
        `).join('')}
      </div>`
    : '';

  const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>${title}</title>
      <style>
        @page {
          size: A4 portrait;
          margin: 12mm 14mm 14mm 14mm;
        }
        @page landscape {
          size: A4 landscape;
        }
        * {
          box-sizing: border-box;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        body {
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          margin: 0;
          padding: 0;
          color: #0f172a;
          background: #ffffff;
          font-size: 11px;
          line-height: 1.4;
        }
        .report-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 14px;
          border-bottom: 2px solid #0284c7;
          padding-bottom: 8px;
          margin-bottom: 12px;
        }
        .brand-block {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }
        .brand-logo-badge {
          width: 34px;
          height: 34px;
          flex-shrink: 0;
          background: #0284c7;
          color: #ffffff;
          border-radius: 5px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-weight: 700;
          font-size: 13px;
          letter-spacing: 0.02em;
        }
        .company-name {
          font-size: 17px;
          line-height: 1.15;
          font-weight: 800;
          color: #0f172a;
          letter-spacing: 0.02em;
        }
        .company-subtitle {
          font-size: 9px;
          color: #64748b;
          margin-top: 1px;
          font-weight: 500;
        }
        .doc-title-block {
          text-align: right;
          max-width: 50%;
        }
        .doc-title {
          font-size: 16px;
          line-height: 1.15;
          font-weight: 800;
          color: #0369a1;
          margin: 0 0 1px;
          text-transform: uppercase;
          letter-spacing: -0.02em;
        }
        .doc-sub {
          font-size: 9px;
          color: #64748b;
          margin-top: 1px;
        }
        .status-badge {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 8.5px;
          font-weight: 700;
          padding: 1.5px 7px;
          border-radius: 4px;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          border: 1px solid transparent;
          line-height: 1.25;
          white-space: nowrap;
        }
        .status-badge-pending { background: #fef3c7; color: #a16207; border-color: #fde68a; }
        .status-badge-success { background: #dcfce7; color: #15803d; border-color: #bbf7d0; }
        .status-badge-cancelled { background: #fff1f2; color: #be123c; border-color: #fecdd3; }
        .status-badge-service { background: #dbeafe; color: #1d4ed8; border-color: #bfdbfe; }
        .status-badge-neutral { background: #f1f5f9; color: #64748b; border-color: #e2e8f0; }
        .status-dot { width: 4px; height: 4px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
        .meta-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
          gap: 6px 16px;
          background-color: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 6px;
          padding: 8px 12px;
          margin-bottom: 14px;
        }
        .meta-item {
          display: flex;
          gap: 6px;
          font-size: 10.5px;
        }
        .meta-label {
          font-weight: 700;
          color: #475569;
        }
        .meta-value {
          color: #0f172a;
          font-weight: 600;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 14px;
        }
        th {
          background-color: #0284c7;
          color: #ffffff;
          font-weight: 700;
          font-size: 9.5px;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          padding: 6px 8px;
          border: 1px solid #0284c7;
        }
        td {
          padding: 6px 8px;
          border: 1px solid #e2e8f0;
          font-size: 10px;
        }
        .even-row {
          background-color: #f8fafc;
        }
        .summary-container {
          display: flex;
          justify-content: flex-end;
          gap: 12px;
          margin-top: 10px;
          margin-bottom: 16px;
        }
        .summary-box {
          background-color: #f0fdf4;
          border: 1px solid #bbf7d0;
          border-radius: 6px;
          padding: 6px 12px;
          text-align: right;
        }
        .summary-label {
          display: block;
          font-size: 9px;
          color: #166534;
          font-weight: 700;
          text-transform: uppercase;
        }
        .summary-val {
          font-size: 12px;
          color: #15803d;
          font-weight: 800;
        }
        .report-footer {
          margin-top: 24px;
          border-top: 2px solid #0284c7;
          padding-top: 6px;
          font-size: 8px;
          color: #64748b;
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          gap: 14px;
          break-inside: avoid;
        }
        .report-footer .footer-left strong {
          display: block;
          color: #475569;
          font-weight: 700;
          margin-bottom: 1px;
          font-size: 8.5px;
        }
        .report-footer .footer-center {
          text-align: center;
          color: #475569;
          font-size: 8.5px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 1px;
        }
        .report-footer .footer-right {
          text-align: right;
          color: #64748b;
          font-size: 8px;
        }
        .report-footer .footer-right strong {
          display: block;
          color: #0f172a;
          font-weight: 700;
          font-size: 8.5px;
        }
      </style>
    </head>
    <body>
      <div class="report-header">
        <div class="brand-block">
          <div class="brand-logo-badge">NBH</div>
          <div>
            <div class="company-name">NBH ENTERPRISE</div>
            <div class="company-subtitle">Direct Import &amp; Distribution · Enterprise Reports &amp; Directory</div>
          </div>
        </div>
        <div class="doc-title-block">
          <h1 class="doc-title">${title}</h1>
          ${subtitle ? `<div class="doc-sub">${subtitle}</div>` : ''}
          <div class="doc-sub">Generated: ${currentDate}</div>
        </div>
      </div>

      ${metaHtml}

      <table>
        ${tableHeaderHtml}
        <tbody>
          ${tableRowsHtml}
        </tbody>
      </table>

      ${summaryHtml}

      <footer class="report-footer">
        <div class="footer-left">
          <strong>NBH ENTERPRISE · ${footerNote}</strong>
          <span>Official Business Directory Record · Enterprise Resource Planning</span>
        </div>
        <div class="footer-center">
          <div class="page-label">A4 Directory Report</div>
          <span class="footer-sub-label">${title}</span>
        </div>
        <div class="footer-right">
          <strong>NBH ENTERPRISE</strong>
          <span>Generated ${currentDate}</span>
        </div>
      </footer>


    </body>
    </html>
  `;

  return executeA4Print(html, title);
}

export {
  printCustomerStatementA4,
  printCustomerGroupRosterA4,
  printCustomerDirectoryA4,
  printCustomerLedgerA4,
  executeA4Print,
} from './customerPrintTemplates.js';

export default printA4Report;
