import test from 'node:test';
import assert from 'node:assert/strict';
import { printA4Report } from '../src/utils/printReport.js';
import { heldBillHtml } from '../src/utils/heldBillPrint.js';

test('printA4Report generates unified corporate brand header, 3-column footer, and status badge colorings', () => {
  let capturedHtml = '';
  const mockWindow = {
    document: {
      open() {},
      write(content) {
        capturedHtml = content;
      },
      close() {},
      title: '',
      querySelectorAll() {
        return [];
      },
    },
    readyState: 'complete',
    focus() {},
    print() {},
    close() {},
    addEventListener() {},
  };

  globalThis.window = {
    open: () => mockWindow,
  };

  const columns = [
    { header: 'Quotation #', accessor: 'quotationNumber' },
    { header: 'Customer', accessor: 'customerName' },
    { header: 'Status', accessor: 'status' },
    { header: 'Total (LKR)', accessor: 'totalAmount', align: 'right' },
  ];

  const data = [
    { quotationNumber: 'QT-2026-001', customerName: 'Apex Distributors', status: 'CREATED', totalAmount: '125,000.00' },
    { quotationNumber: 'QT-2026-002', customerName: 'Global Traders', status: 'DRAFT', totalAmount: '45,000.00' },
    { quotationNumber: 'QT-2026-003', customerName: 'City Mart', status: 'CANCELLED', totalAmount: '12,500.00' },
    { quotationNumber: 'QT-2026-004', customerName: 'Prime Retail', status: 'STOCK_ADJUSTED', totalAmount: '88,000.00' },
  ];

  printA4Report({
    title: 'Customer Quotations Directory',
    columns,
    data,
    metaItems: [{ label: 'Exported By', value: 'System Admin' }],
  });

  // Verify Header
  assert.ok(capturedHtml.includes('class="brand-block"'), 'Header must contain brand-block');
  assert.ok(capturedHtml.includes('class="brand-logo-badge"'), 'Header must contain NBH logo badge');
  assert.ok(capturedHtml.includes('NBH ENTERPRISE'), 'Header must contain NBH ENTERPRISE');
  assert.ok(capturedHtml.includes('Direct Import &amp; Distribution · Enterprise Reports &amp; Directory'), 'Header must contain corporate distribution subtitle');
  assert.ok(capturedHtml.includes('Customer Quotations Directory'), 'Doc title must be present');
  assert.ok(capturedHtml.includes('border-bottom: 2px solid #0284c7;'), 'Header bottom border must be 2px solid #0284c7');

  // Verify Status Badges and Colorings
  assert.ok(capturedHtml.includes('class="status-badge status-badge-success"'), 'CREATED status must be status-badge-success');
  assert.ok(capturedHtml.includes('status-badge-pending'), 'DRAFT status must be status-badge-pending');
  assert.ok(capturedHtml.includes('status-badge-cancelled'), 'CANCELLED status must be status-badge-cancelled');
  assert.ok(capturedHtml.includes('status-badge-service'), 'STOCK_ADJUSTED status must be status-badge-service');
  assert.ok(capturedHtml.includes('class="status-dot"'), 'Status badges must have a status-dot indicator');

  // Verify CSS Color Tokens match StatusBadge.css exactly
  assert.ok(capturedHtml.includes('.status-badge-success { background: #dcfce7; color: #15803d; border-color: #bbf7d0; }'), 'Success badge colors');
  assert.ok(capturedHtml.includes('.status-badge-pending { background: #fef3c7; color: #a16207; border-color: #fde68a; }'), 'Pending badge colors');
  assert.ok(capturedHtml.includes('.status-badge-cancelled { background: #fff1f2; color: #be123c; border-color: #fecdd3; }'), 'Cancelled badge colors');
  assert.ok(capturedHtml.includes('.status-badge-service { background: #dbeafe; color: #1d4ed8; border-color: #bfdbfe; }'), 'Service badge colors');

  // Verify 3-Column Corporate Footer
  assert.ok(capturedHtml.includes('class="report-footer"'), 'Report footer present');
  assert.ok(capturedHtml.includes('border-top: 2px solid #0284c7;'), 'Footer border top must be 2px solid #0284c7');
  assert.ok(capturedHtml.includes('class="footer-left"'), 'Footer left block present');
  assert.ok(capturedHtml.includes('class="footer-center"'), 'Footer center block present');
  assert.ok(capturedHtml.includes('class="footer-right"'), 'Footer right block present');
  assert.ok(capturedHtml.includes('A4 Directory Report'), 'Footer center page indicator');
});

test('heldBillHtml produces matching status badge tones, raised signatures, and 3-column corporate footer', () => {
  const activeBill = {
    heldNumber: 'HLD-9001',
    customerName: 'Samson Auto Care',
    status: 'BILLED',
    createdAt: '2026-11-19T10:00:00',
    items: [
      { productName: 'Brake Pad Set', productSku: 'BP-01', unitPrice: 2500, quantity: 2, discountRate: 0, totalPrice: 5000 },
    ],
  };

  const html = heldBillHtml(activeBill);

  // Status badge styling
  assert.ok(html.includes('status-badge status-badge-success'), 'BILLED held bill should have status-badge-success');
  assert.ok(html.includes('.status-badge-success{background:#dcfce7;color:#15803d;border-color:#bbf7d0}'), 'Success status tone colors');
  assert.ok(html.includes('.status-badge-pending{background:#fef3c7;color:#a16207;border-color:#fde68a}'), 'Pending status tone colors');

  // Signatures raised 1.5 cm from footer
  assert.ok(html.includes('margin-bottom:1.5cm;'), 'Signatures section must have margin-bottom 1.5cm');

  // 3-Column corporate footer with 2px blue top border
  assert.ok(html.includes('border-top:2px solid #0284c7;'), 'Held bill footer must have 2px blue border');
  assert.ok(html.includes('class="footer-left"'), 'Footer left brand copy present');
  assert.ok(html.includes('class="footer-center"'), 'Footer center label present');
  assert.ok(html.includes('class="footer-right"'), 'Footer right doc label present');
  assert.ok(html.includes('Customer Onhold Copy'), 'Footer title matches');

  // Cancelled bill test
  const cancelledBill = {
    ...activeBill,
    status: 'CANCELLED',
    cancellationReason: 'Order voided by customer',
  };
  const cancelledHtml = heldBillHtml(cancelledBill);
  assert.ok(cancelledHtml.includes('status-badge status-badge-cancelled'), 'Cancelled bill should have status-badge-cancelled');
});
