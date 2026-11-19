import test from 'node:test';
import assert from 'node:assert/strict';
import { invoicePrintHtml } from '../src/utils/invoicePrint.js';

test('single-page invoice: footer is pinned, signatures & end-of-invoice watermark present, page 1 of 1', () => {
  const invoice = {
    invoiceNumber: 'INV-SINGLE-01',
    customerName: 'Quick Mart Ltd',
    customerCode: 'CUST-001',
    invoiceDate: '2026-11-19',
    netTotal: 1500,
    items: [
      { productName: 'Engine Oil 5W30', productSku: 'OIL-001', quantity: 2, unitPrice: 500, totalPrice: 1000 },
      { productName: 'Oil Filter Standard', productSku: 'FLT-002', quantity: 1, unitPrice: 500, totalPrice: 500 },
    ],
  };

  const html = invoicePrintHtml(invoice);
  const sheets = html.split('<section>').slice(1);

  // Exactly 1 section
  assert.equal(sheets.length, 1, 'Single page invoice should render exactly 1 sheet');
  const sheet = sheets[0];

  // Sheet watermark
  assert.ok(sheet.includes('class="invoice-sheet-watermark"'), 'Must have sheet background watermark');
  assert.ok(sheet.includes('NBH ENTERPRISE'), 'Watermark text NBH ENTERPRISE');

  // Main header & upper grid
  assert.ok(sheet.includes('class="document-header"'), 'Page 1 has main document header');
  assert.ok(sheet.includes('class="upper-grid"'), 'Page 1 has customer/invoice metadata banner');
  assert.ok(sheet.includes('Quick Mart Ltd'), 'Customer name present');

  // Table items
  assert.ok(sheet.includes('Engine Oil 5W30'), 'Product 1 rendered');
  assert.ok(sheet.includes('Oil Filter Standard'), 'Product 2 rendered');

  // Bottom cards
  assert.ok(sheet.includes('class="bottom"'), 'Totals card rendered');
  assert.ok(sheet.includes('Overall Packing Count'), 'Packing count card rendered');
  assert.ok(sheet.includes('Return Policy'), 'Commercial notice rendered');

  // Letterhead brand & tagline
  assert.ok(sheet.includes('Direct Import &amp; Distribution · Commercial Invoice'), 'Letterhead tagline must be Direct Import & Distribution');

  // Signatures
  assert.ok(sheet.includes('class="signatures"'), 'Signatures block rendered');
  assert.ok(sheet.includes('Prepared / Authorized By'), 'Prepared by signature box');
  assert.ok(sheet.includes('Customer Acceptance'), 'Customer acceptance signature box');

  // End of invoice watermark below signatures
  assert.ok(sheet.includes('class="end-of-invoice-watermark"'), 'End of invoice watermark rendered');
  assert.ok(sheet.includes('END OF INVOICE'), 'END OF INVOICE text rendered');

  // Ensure end-of-invoice watermark comes AFTER signatures and BEFORE footer
  const sigIndex = sheet.indexOf('class="signatures"');
  const watermarkIndex = sheet.indexOf('class="end-of-invoice-watermark"');
  const footerIndex = sheet.indexOf('class="document-footer"');
  assert.ok(sigIndex < watermarkIndex, 'Signatures must appear before end-of-invoice watermark');
  assert.ok(watermarkIndex < footerIndex, 'End-of-invoice watermark must appear before footer');

  // Footer
  assert.ok(sheet.includes('class="document-footer"'), 'Document footer rendered');
  assert.ok(sheet.includes('Page 1 of 1'), 'Footer page label shows Page 1 of 1');
  assert.ok(sheet.includes('NBH ENTERPRISE · Commercial Sales Invoice'), 'Footer brand text present');
  assert.ok(sheet.includes('+94 77 123 4567'), 'Footer hotline present');
});

test('multi-page invoice (25 items): dynamically breaks across pages with aligned footer on every page', () => {
  const items = Array.from({ length: 25 }, (_, i) => ({
    productName: `Auto Component Part #${i + 1}`,
    productSku: `SKU-${1000 + i}`,
    quantity: (i % 5) + 1,
    unitPrice: 100 * (i + 1),
    totalPrice: ((i % 5) + 1) * 100 * (i + 1),
  }));

  const invoice = {
    invoiceNumber: 'INV-MULTI-25',
    customerName: 'Mega Logistics Corp',
    customerCode: 'CUST-089',
    invoiceDate: '2026-11-19',
    netTotal: items.reduce((s, it) => s + it.totalPrice, 0),
    items,
  };

  const html = invoicePrintHtml(invoice);
  const sheets = html.split('<section>').slice(1);

  // Must have multiple sheets (> 1)
  assert.ok(sheets.length >= 2, `Expected multi-page sheets, got ${sheets.length}`);
  const totalPages = sheets.length;

  // Verify EVERY sheet has sheet-watermark, sheet-bottom, and document-footer with accurate Page X of Y
  sheets.forEach((sheet, index) => {
    const pageNum = index + 1;
    const isFirst = pageNum === 1;
    const isLast = pageNum === totalPages;

    // Sheet background watermark
    assert.ok(sheet.includes('class="invoice-sheet-watermark"'), `Sheet ${pageNum} must have sheet watermark`);

    // Pinned bottom container
    assert.ok(sheet.includes('class="sheet-bottom"'), `Sheet ${pageNum} must have sheet-bottom container`);

    // Aligned footer on EVERY page
    assert.ok(sheet.includes('class="document-footer"'), `Sheet ${pageNum} must have document-footer`);
    assert.ok(
      sheet.includes(`Page ${pageNum} of ${totalPages}`),
      `Sheet ${pageNum} footer must display "Page ${pageNum} of ${totalPages}"`
    );

    if (isFirst) {
      assert.ok(sheet.includes('class="document-header"'), 'Page 1 must have main document header');
      assert.ok(sheet.includes('class="upper-grid"'), 'Page 1 must have upper grid banner');
      assert.ok(sheet.includes('class="continuation-indicator"'), 'Page 1 must indicate continuation to next page');
      assert.ok(!sheet.includes('class="signatures"'), 'Page 1 should not have signatures block in multi-page');
      assert.ok(!sheet.includes('class="end-of-invoice-watermark"'), 'Page 1 should not have end watermark');
    } else {
      assert.ok(sheet.includes('class="continuation-header"'), `Page ${pageNum} must have continuation header`);
      assert.ok(!sheet.includes('class="document-header"'), `Page ${pageNum} must not have full document header`);
    }

    if (isLast) {
      assert.ok(sheet.includes('class="bottom"'), 'Final sheet must have totals & packing bottom cards');
      assert.ok(sheet.includes('class="signatures"'), 'Final sheet must have signatures block');
      assert.ok(sheet.includes('class="end-of-invoice-watermark"'), 'Final sheet must have end-of-invoice watermark');
      assert.ok(!sheet.includes('class="continuation-indicator"'), 'Final sheet must not have continuation indicator');

      // Ordering check on final sheet
      const sigIdx = sheet.indexOf('class="signatures"');
      const stampIdx = sheet.indexOf('class="end-of-invoice-watermark"');
      const footIdx = sheet.indexOf('class="document-footer"');
      assert.ok(sigIdx < stampIdx, 'Signatures before watermark on final sheet');
      assert.ok(stampIdx < footIdx, 'Watermark before footer on final sheet');
    }
  });

  // Check continuous row numbering across pages
  assert.ok(html.includes('>1</td>'), 'Row 1 rendered on page 1');
  assert.ok(html.includes('>25</td>'), 'Row 25 rendered on later page');
});

test('multi-page invoice with sales returns: returns and totals appear on last page with watermark', () => {
  const items = Array.from({ length: 15 }, (_, i) => ({
    productName: `Hydraulic Hose #${i + 1}`,
    productSku: `HYD-${100 + i}`,
    quantity: 2,
    unitPrice: 200,
    totalPrice: 400,
  }));

  const invoice = {
    invoiceNumber: 'INV-RET-01',
    customerName: 'Industrial Repairs Ltd',
    invoiceDate: '2026-11-19',
    netTotal: 6000,
    items,
    appliedSalesReturns: [
      {
        returnNumber: 'SR-2026-001',
        creditNoteNumber: 'CN-2026-001',
        amount: 800,
        totalAmount: 800,
        items: [
          { productName: 'Damaged Hose', productSku: 'HYD-099', quantity: 2, unitPrice: 400, grossAmount: 800, totalPrice: 800 },
        ],
      },
    ],
  };

  const html = invoicePrintHtml(invoice);
  const sheets = html.split('<section>').slice(1);
  assert.ok(sheets.length >= 2, 'Should paginate across 2+ pages due to returns and 15 items');

  const lastSheet = sheets[sheets.length - 1];
  assert.ok(lastSheet.includes('class="sales-returns"'), 'Sales returns displayed on final sheet');
  assert.ok(lastSheet.includes('SR-2026-001'), 'Return number in sales returns');
  assert.ok(lastSheet.includes('CN-2026-001'), 'Credit note number in sales returns');
  assert.ok(lastSheet.includes('Net Invoice Total'), 'Net invoice total after returns in summary');
  assert.ok(lastSheet.includes('class="signatures"'), 'Signatures on final sheet');
  assert.ok(lastSheet.includes('class="end-of-invoice-watermark"'), 'End of invoice watermark on final sheet');
  assert.ok(lastSheet.includes('class="document-footer"'), 'Document footer on final sheet');
});

test('A4 print CSS constraints ensure footer alignment at bottom of 296.5mm page', () => {
  const html = invoicePrintHtml({
    invoiceNumber: 'INV-CSS-TEST',
    customerName: 'CSS Check Co',
    items: [{ productName: 'Sample', quantity: 1, unitPrice: 10, totalPrice: 10 }],
  });

  // Verify key CSS rules that guarantee exact A4 alignment:
  assert.ok(html.includes('size: A4 portrait;'), '@page size A4 portrait');
  assert.ok(html.includes('height: 296.5mm;'), 'Fixed 296.5mm section height for exact A4 sheet');
  assert.ok(html.includes('max-height: 296.5mm;'), 'Max-height prevents sheet overflowing');
  assert.ok(html.includes('overflow: hidden;'), 'Overflow hidden prevents spillover blank pages');
  assert.ok(html.includes('display: flex;'), 'Flexbox layout on section');
  assert.ok(html.includes('flex-direction: column;'), 'Column flex direction on section');
  assert.ok(html.includes('margin-top: auto;'), 'margin-top: auto pushes sheet-bottom to bottom');
  assert.ok(html.includes('border-top: 2px solid #0284c7;'), 'Footer blue border line');
  assert.ok(html.includes('.end-of-invoice-watermark'), 'End of invoice watermark styling present');
  assert.ok(html.includes('.invoice-sheet-watermark'), 'Invoice sheet watermark styling present');
});
