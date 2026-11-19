import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('HeldBillDetails renders with corporate letterhead, 3-column details summary, remarks in header, and invoice bill styling', async () => {
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);

  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });

  try {
    const { default: HeldBillDetails } = await server.ssrLoadModule('/src/components/HeldBillDetails.jsx');

    const sampleBill = {
      id: 99,
      heldNumber: 'HLD-2026-0001',
      status: 'STOCK_ADJUSTED',
      customerName: 'Southern Auto Spares',
      customerCode: 'CUST-333',
      customerPhone: '+94 77 987 6543',
      customerAddress: '12 Matara Road, Galle',
      createdBy: 'cashier1',
      createdByName: 'Nimal Silva',
      createdByEmployeeCode: 'EMP-01',
      warehouseName: 'Main Warehouse',
      invoiceDate: '2026-11-19T09:30:00',
      createdAt: '2026-11-19T09:30:00',
      notes: 'Urgent delivery requested by customer.',
      packing: {
        boxes: 3,
        bags: 1,
        pBags: 0,
        othersText: 'Pallet 1',
      },
      netTotal: 18500,
      items: [
        {
          id: 101,
          productSku: 'ALT-100',
          productName: 'Heavy Duty Alternator',
          quantity: 2,
          unitPrice: 10000,
          discountRate: 10,
          discountAmount: 2000,
          totalPrice: 18000,
        },
        {
          id: 102,
          productSku: 'BLT-200',
          productName: 'Fan Belt V-Ribbed',
          quantity: 1,
          unitPrice: 500,
          discountRate: 0,
          discountAmount: 0,
          totalPrice: 500,
        },
      ],
    };

    let closed = false;
    let edited = false;

    await act(async () => {
      root.render(
        React.createElement(HeldBillDetails, {
          bill: sampleBill,
          user: { username: 'cashier1', permissions: ['SALES_EDIT', 'SALES_CREATE'] },
          onClose: () => { closed = true; },
          onEdit: () => { edited = true; },
        })
      );
    });

    const popup = host.querySelector('.onhold-details-popup');
    assert.ok(popup, 'Onhold details popup dialog must exist');

    // 1. Verify Corporate Letterhead
    const brand = popup.querySelector('.invoice-letterhead-brand');
    assert.ok(brand, 'Letterhead brand must exist');
    assert.ok(brand.textContent.includes('NBH ENTERPRISE'), 'Company name must match');
    assert.ok(brand.textContent.includes('Direct Import & Distribution'), 'Brand tagline must be Direct Import & Distribution');

    const eyebrow = popup.querySelector('.invoice-popup-eyebrow');
    assert.ok(eyebrow, 'Eyebrow must exist');
    assert.equal(eyebrow.textContent, 'Customer onhold bill');

    const heading = popup.querySelector('.invoice-number-status h3');
    assert.equal(heading.textContent, 'HLD-2026-0001');

    // 2. Verify 3-Column Summary Card
    const summaryCard = popup.querySelector('.invoice-header-summary');
    assert.ok(summaryCard, '3-Column summary card must exist');

    // Section 1: Customer Details
    const customerSection = summaryCard.querySelector('.invoice-header-customer');
    assert.ok(customerSection, 'Customer section must exist');
    assert.ok(customerSection.textContent.includes('Southern Auto Spares'));
    assert.ok(customerSection.textContent.includes('CUST-333'));
    assert.ok(customerSection.textContent.includes('12 Matara Road, Galle'));
    assert.ok(customerSection.textContent.includes('+94 77 987 6543'));

    // Section 2: Bill Details
    const billDetailsSection = summaryCard.querySelector('.invoice-header-context');
    assert.ok(billDetailsSection, 'Bill details section must exist');
    assert.ok(billDetailsSection.textContent.includes('Nimal Silva'));
    assert.ok(billDetailsSection.textContent.includes('Main Warehouse'));
    assert.ok(billDetailsSection.textContent.includes('Packing:'));
    assert.ok(billDetailsSection.textContent.includes('Box 3'));

    // Section 3: Bill Value
    const billValueSection = summaryCard.querySelector('.invoice-header-payment');
    assert.ok(billValueSection, 'Bill value section must exist');
    assert.ok(billValueSection.textContent.includes('Net Bill Total'));
    assert.ok(billValueSection.textContent.includes('18500.00'));

    // 3. Verify Remarks in Header Block
    const headerBlock = popup.querySelector('.invoice-popup-header-block');
    assert.ok(headerBlock, 'Header block must exist');
    const remarksAside = headerBlock.querySelector('.invoice-document-notes');
    assert.ok(remarksAside, 'Remarks aside must be inside header block');
    assert.ok(remarksAside.textContent.includes('Urgent delivery requested by customer'));

    // 4. Verify Single-Line Actions Bar
    const actionsBar = popup.querySelector('.invoice-document-actions');
    assert.ok(actionsBar, 'Actions bar must exist');
    const printBtn = actionsBar.querySelector('.purchase-inspection-table-print');
    assert.ok(printBtn, 'Print button must exist');

    const editBtn = actionsBar.querySelector('button.btn-glass');
    assert.ok(editBtn, 'Edit Warehouse Review button must exist');
    await act(async () => editBtn.click());
    assert.equal(edited, true, 'Edit button must trigger onEdit');

    // 5. Verify Line Items Table
    const tableHeading = popup.querySelector('.onhold-line-items-header h4');
    assert.ok(tableHeading.textContent.includes('ONHOLD LINE ITEMS (2)'));

    const rows = popup.querySelectorAll('.erp-table tbody tr');
    assert.equal(rows.length, 2, 'Must have 2 item rows');
    assert.ok(rows[0].textContent.includes('Heavy Duty Alternator'));
    assert.ok(rows[0].textContent.includes('ALT-100'));
    assert.ok(rows[1].textContent.includes('Fan Belt V-Ribbed'));

    // 6. Verify Bottom Totals Card
    const totalsCard = popup.querySelector('.invoice-merged-totals');
    assert.ok(totalsCard, 'Bottom totals card must exist');
    assert.ok(totalsCard.textContent.includes('Subtotal'));
    assert.ok(totalsCard.textContent.includes('Discount'));
    assert.ok(totalsCard.textContent.includes('Net Bill Total'));
    assert.ok(totalsCard.textContent.includes('18500.00'));

    // 7. Verify Close Button & Escape Key
    const closeBtn = popup.querySelector('.invoice-details-close');
    assert.ok(closeBtn, 'Close button must exist in header');
    await act(async () => closeBtn.click());
    assert.equal(closed, true, 'Close handler must be called');

    closed = false;
    await act(async () => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' })));
    assert.equal(closed, true, 'Escape key must trigger close');

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});
