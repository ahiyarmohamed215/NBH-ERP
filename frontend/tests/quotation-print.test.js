import test from 'node:test';
import assert from 'node:assert/strict';
import { quotationPrintHtml, printQuotationDocument } from '../src/utils/quotationPrint.js';

test('quotationPrintHtml generates invoice-style A4 corporate bill with letterhead, 3-column metadata, and remarks in header', () => {
  const quotation = {
    quotationNumber: 'QTN-2026-0001',
    status: 'PENDING',
    customerName: 'Apex Motors Ltd',
    customerCode: 'CUST-001',
    customerAddress: '45 Galle Road, Colombo 03',
    customerPhone: '+94 77 123 4567',
    customerEmail: 'apex@example.lk',
    createdBy: 'John Doe',
    quotationDate: '2026-11-19',
    validUntil: '2026-12-19T18:00:00',
    notes: 'Standard 30-day warranty on all parts.',
    terms: 'Payment terms: Net 30 upon invoice conversion.',
    subtotal: 10000,
    discountAmount: 1000,
    taxAmount: 200,
    totalAmount: 9200,
    items: [
      {
        productSku: 'BRK-001',
        productName: 'Brake Disc Rotor',
        quantity: 2,
        unitPrice: 5000,
        discountRate: 10,
        discountAmount: 1000,
        totalPrice: 9000,
      },
    ],
  };

  const html = quotationPrintHtml(quotation);

  // 1. A4 Sheet Dimensions and Print CSS constraints
  assert.ok(html.includes('size: A4 portrait;'), 'Must specify A4 portrait size');
  assert.ok(html.includes('width: 210mm;'), 'Must have 210mm width');
  assert.ok(html.includes('height: 296.5mm;'), 'Must have 296.5mm exact height constraint');
  assert.ok(html.includes('min-height: 296.5mm;'), 'Must have min-height 296.5mm');
  assert.ok(html.includes('max-height: 296.5mm;'), 'Must have max-height 296.5mm');

  // 2. Corporate Letterhead
  assert.ok(html.includes('NBH ENTERPRISE'), 'Company name must be in letterhead');
  assert.ok(html.includes('Direct Import &amp; Distribution · Customer Quotation'), 'Tagline must match ERP brand');
  assert.ok(html.includes('CUSTOMER QUOTATION'), 'Document title must be CUSTOMER QUOTATION');
  assert.ok(html.includes('QTN-2026-0001'), 'Quotation number must be present');
  assert.ok(html.includes('PENDING'), 'Status badge must be present');

  // 3. 3-Column Metadata Card
  assert.ok(html.includes('Customer Details'), 'Customer details column header must exist');
  assert.ok(html.includes('Apex Motors Ltd'), 'Customer name must be present');
  assert.ok(html.includes('CUST-001'), 'Customer code must be present');
  assert.ok(html.includes('45 Galle Road, Colombo 03'), 'Customer address must be present');
  assert.ok(html.includes('+94 77 123 4567'), 'Customer phone must be present');
  assert.ok(html.includes('apex@example.lk'), 'Customer email must be present');

  assert.ok(html.includes('Quotation Details'), 'Quotation details column header must exist');
  assert.ok(html.includes('John Doe'), 'Prepared By must be present');
  assert.ok(html.includes('Quotation Date:'), 'Quotation date must be present');
  assert.ok(html.includes('Valid Until:'), 'Valid until must be present');

  assert.ok(html.includes('Quotation Value'), 'Quotation value column header must exist');
  assert.ok(html.includes('Total Estimated Amount:'), 'Total estimated amount caption must exist');
  assert.ok(html.includes('9,200.00'), 'Formatted total must exist');

  // 4. Remarks / Terms in Header
  assert.ok(html.includes('Remarks / Terms'), 'Remarks / Terms header label must exist');
  assert.ok(html.includes('Standard 30-day warranty on all parts.'), 'Quotation notes must be present');
  assert.ok(html.includes('Payment terms: Net 30 upon invoice conversion.'), 'Quotation terms must be present');

  // 5. Line items table with clear corporate contrast headers
  assert.ok(html.includes('QUOTATION LINE ITEMS'), 'Line items section header must exist');
  assert.ok(html.includes('Brake Disc Rotor'), 'Product name must exist in table');
  assert.ok(html.includes('BRK-001'), 'Product SKU must exist in table');
  assert.ok(html.includes('Disc %'), 'Discount percentage column must exist');

  // 6. Bottom Totals and Commercial Notice
  assert.ok(html.includes('Thank you for your business!'), 'Commercial notice thank you header must exist');
  assert.ok(html.includes('Quotation Validity'), 'Quotation validity notice must exist');
  assert.ok(html.includes('Order Confirmation'), 'Order confirmation notice must exist');
  assert.ok(html.includes('Total Quotation Amount'), 'Total quotation amount row must exist');

  // 7. Signatures (Without END OF QUOTATION or Watermark, elevated 1.5cm above footer)
  assert.ok(html.includes('Prepared / Authorized By'), 'Prepared / Authorized signature block must exist');
  assert.ok(html.includes('Customer Acceptance'), 'Customer Acceptance signature block must exist');
  assert.ok(html.includes('margin-bottom: 1.5cm;'), 'Signatures must have 1.5cm bottom margin above footer');
  assert.ok(!html.includes('END OF QUOTATION'), 'End of quotation seal watermark must be removed');
  assert.ok(!html.includes('class="invoice-sheet-watermark"'), 'Background sheet diagonal watermark must be removed');

  // 8. Pinned Footer
  assert.ok(html.includes('Page 1 of 1'), 'Footer page count must be Page 1 of 1');
  assert.ok(html.includes('border-top: 2px solid #0284c7;'), 'Footer must have 2px corporate blue top border');
  assert.ok(html.includes('Official Quotation Copy'), 'Footer official copy notice must exist');
});

test('quotationPrintHtml space-based pagination splits 25 items across multiple A4 sheets with continuation headers and aligned footers', () => {
  const items = Array.from({ length: 25 }, (_, i) => ({
    productSku: `SKU-${1000 + i}`,
    productName: `Industrial Auto Component Item #${i + 1}`,
    quantity: (i % 5) + 1,
    unitPrice: 1500 + i * 100,
    discountRate: i % 2 === 0 ? 5 : 0,
    discountAmount: i % 2 === 0 ? 150 : 0,
    totalPrice: (1500 + i * 100) * ((i % 5) + 1) - (i % 2 === 0 ? 150 : 0),
  }));

  const total = items.reduce((sum, item) => sum + item.totalPrice, 0);

  const quotation = {
    quotationNumber: 'QTN-2026-0099',
    status: 'ACCEPTED',
    customerName: 'Mega Logistics Corp',
    customerCode: 'MEGA-777',
    createdBy: 'Sarah Smith',
    quotationDate: '2026-11-19',
    validUntil: '2026-12-25',
    subtotal: total,
    totalAmount: total,
    items,
  };

  const html = quotationPrintHtml(quotation);

  // Must have multiple <section> tags (sheets)
  const sheetMatches = html.match(/<section>/g);
  assert.ok(sheetMatches && sheetMatches.length >= 2, `Must paginate into at least 2 sheets, got ${sheetMatches?.length}`);

  // Page 1 must have the main document header
  assert.ok(html.includes('CUSTOMER QUOTATION'), 'Page 1 must have main header');

  // Page 2+ must have continuation header
  assert.ok(html.includes('class="continuation-header"'), 'Subsequent pages must have continuation header');
  assert.ok(html.includes('QUOTATION LINE ITEMS (Continued)'), 'Subsequent pages must have continuation table title');

  // Row numbers must be continuous across pages (e.g. #1 and #25 must both be present)
  assert.ok(html.includes('<td style="text-align:center;color:#64748b;">1</td>'), 'Row 1 must be present');
  assert.ok(html.includes('<td style="text-align:center;color:#64748b;">25</td>'), 'Row 25 must be present');

  // Each page must have its own pinned footer with accurate page count
  assert.ok(html.includes('Page 1 of'), 'Page 1 footer must show Page 1 of N');
  assert.ok(html.includes(`Page ${sheetMatches.length} of ${sheetMatches.length}`), `Last page footer must show Page ${sheetMatches.length} of ${sheetMatches.length}`);

  // Last page must have signatures, totals, and no end of quotation watermark
  assert.ok(html.includes('Prepared / Authorized By'), 'Signatures must appear on last sheet');
  assert.ok(!html.includes('END OF QUOTATION'), 'End of quotation watermark must be removed from last sheet');
});

test('quotationPrintHtml handles empty items gracefully without throwing', () => {
  const quotation = {
    quotationNumber: 'QTN-EMPTY-01',
    status: 'PENDING',
    customerName: 'Empty Customer',
    items: [],
  };

  const html = quotationPrintHtml(quotation);
  assert.ok(html.includes('No product items in this quotation'), 'Must display empty item state');
  assert.ok(html.includes('Page 1 of 1'), 'Empty quotation must produce single sheet');
});

test('quotationPrintHtml applies green status-badge-success to CREATED status and matching palette for others', () => {
  const createdHtml = quotationPrintHtml({ quotationNumber: 'QTN-C1', status: 'CREATED' });
  assert.ok(createdHtml.includes('status-badge-success'), 'CREATED quotation must have green status-badge-success class');
  assert.ok(createdHtml.includes('CREATED'), 'CREATED label must appear');

  const acceptedHtml = quotationPrintHtml({ quotationNumber: 'QTN-C2', status: 'ACCEPTED' });
  assert.ok(acceptedHtml.includes('status-badge-success'), 'ACCEPTED quotation must have green status-badge-success class');

  const draftHtml = quotationPrintHtml({ quotationNumber: 'QTN-C3', status: 'DRAFT' });
  assert.ok(draftHtml.includes('status-badge-pending'), 'DRAFT quotation must have status-badge-pending class');

  const cancelledHtml = quotationPrintHtml({ quotationNumber: 'QTN-C4', status: 'CANCELLED' });
  assert.ok(cancelledHtml.includes('status-badge-cancelled'), 'CANCELLED quotation must have status-badge-cancelled class');
});

test('quotationPrintHtml groups held-bill quotation by warehouse and onhold bill, paginates cleanly across sheets, and avoids double-counting bill discount', () => {
  const sections = [];
  for (let b = 1; b <= 8; b += 1) {
    const isMain = b <= 6;
    const items = [1, 2, 3].map((idx) => ({
      id: b * 10 + idx,
      productSku: `WH${isMain ? 1 : 2}-P${b}${idx}`,
      productName: `Hardware Item B${b}-${idx}`,
      quantity: 2,
      unitPrice: 500,
      discountRate: 0,
      discountAmount: 0,
      totalPrice: 1000,
      sourceHeldNumber: `HLD-2026-00010${b}`,
    }));
    const billDiscount = b === 1 ? 200 : 0;
    sections.push({
      warehouseId: isMain ? 1 : 2,
      warehouseCode: isMain ? 'WH-MAIN' : 'WH-WEST',
      warehouseName: isMain ? 'Main Warehouse' : 'West Warehouse',
      billId: 100 + b,
      billNumber: `HLD-2026-00010${b}`,
      billDate: '2026-12-11',
      items,
      subtotal: 3000,
      billDiscount,
      taxAmount: 0,
      total: 3000 - billDiscount,
    });
  }

  const quotation = {
    quotationNumber: 'QT-2026-000010',
    status: 'CREATED',
    customerName: 'Alpha Hardware',
    customerCode: 'CUST-A1',
    customerDeliveryRouteName: 'Colombo North',
    createdBy: 'Admin',
    quotationDate: '2026-12-11',
    validUntil: null,
    subtotal: 24000,
    discountAmount: 200, // equals bill #1 billDiscount -> should NOT show a second Overall Discount of 200
    taxAmount: 0,
    totalAmount: 23800,
    sourceHeldBillIds: sections.map((s) => s.billId),
    sourceHeldNumbers: sections.map((s) => s.billNumber),
    sourceBillCount: sections.length,
    items: sections.flatMap((s) => s.items),
    warehouseSections: sections,
  };

  const html = quotationPrintHtml(quotation);
  const sheetMatches = html.match(/<section>/g);
  assert.ok(sheetMatches && sheetMatches.length >= 2, `Expected multi-page print output, got ${sheetMatches?.length}`);
  assert.ok(html.includes('class="warehouse-group"'), 'Must render Invoice-style warehouse groups');
  assert.ok(html.includes('class="bill-block"'), 'Must render Invoice-style onhold bill blocks');
  assert.ok(html.includes('class="bill-summary"'), 'Must render per-bill summary rows');
  assert.ok(html.includes('Main Warehouse'), 'Main Warehouse heading must appear');
  assert.ok(html.includes('West Warehouse'), 'West Warehouse heading must appear');
  assert.ok(html.includes('HLD-2026-000101'), 'First onhold bill must appear');
  assert.ok(html.includes('HLD-2026-000108'), 'Last onhold bill must appear');
  assert.ok(html.includes('(Continued)'), 'Multi-page warehouse/bill breakdown must include continuation label');
  assert.ok(html.includes('Net Onhold Bill Total'), 'Per-bill net total label must appear');
  assert.ok(html.includes('Onhold Bills Total (8)'), 'Bottom totals must summarize all 8 onhold bills');
  assert.ok(html.includes('23,800.00'), 'Net quotation total must reflect bill discount once (23,800.00)');
  assert.ok(!html.includes('Overall Discount'), 'Must not double-count source bill discount as Overall Discount');
  assert.ok(!html.includes('Valid Until:'), 'Must omit Valid Until when null');
});
