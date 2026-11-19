import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('SalesReturnDetailsModal renders as a Credit Note bill with corporate letterhead, 3-column summary card, and bottom totals', async () => {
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
    const { default: Modal } = await server.ssrLoadModule('/src/components/SalesReturnDetailsModal.jsx');

    const sampleReturn = {
      id: 77,
      returnNumber: 'SR-2026-0777',
      creditNoteNumber: 'CRN-2026-0777',
      status: 'GOOD_RETURN',
      settlementStatus: 'CREDIT_AVAILABLE',
      customerId: 12,
      customerName: 'Ceylon Logistics Ltd',
      customerCode: 'CUST-012',
      customerAddress: '88 Kandy Road, Kiribathgoda',
      customerPhone: '+94 11 234 5678',
      returnDate: '2026-11-19',
      warehouseName: 'Central Depot',
      reason: 'Damaged packaging during transit',
      notes: 'Customer accepted credit note for next billing cycle.',
      availableCredit: 12500,
      totalAmount: 12500,
      items: [
        {
          id: 1,
          productId: 101,
          productSku: 'WHL-101',
          productName: 'Wheel Bearing Hub',
          quantity: 2,
          unitPrice: 6500,
          grossAmount: 13000,
          discountAmount: 500,
          totalAmount: 12500,
          conditionType: 'RESTOCKABLE',
          reason: 'Excess order',
          invoiceNumber: 'INV-2026-0100',
        },
      ],
    };

    let printed = false;
    let closed = false;

    await act(async () => {
      root.render(
        React.createElement(Modal, {
          record: sampleReturn,
          canManage: true,
          canApply: true,
          onClose: () => { closed = true; },
          onPrint: () => { printed = true; },
          onEdit: () => {},
          onCancel: () => {},
        })
      );
    });

    const popup = host.querySelector('.sales-return-details-popup');
    assert.ok(popup, 'Sales return details popup must exist');

    // 1. Corporate Letterhead
    const brand = popup.querySelector('.invoice-letterhead-brand');
    assert.ok(brand, 'Letterhead brand must exist');
    assert.ok(brand.textContent.includes('NBH ENTERPRISE'), 'Brand name must be NBH ENTERPRISE');
    assert.ok(brand.textContent.includes('Direct Import & Distribution'), 'Brand tagline must be Direct Import & Distribution');

    const eyebrow = popup.querySelector('.invoice-popup-eyebrow');
    assert.equal(eyebrow.textContent, 'Commercial Credit Note');

    const heading = popup.querySelector('.invoice-number-status h3');
    assert.equal(heading.textContent, 'CRN-2026-0777');

    // 2. 3-Column Summary Card
    const summaryCard = popup.querySelector('.invoice-header-summary');
    assert.ok(summaryCard, '3-Column summary card must exist');

    const customerSection = summaryCard.querySelector('.invoice-header-customer');
    assert.ok(customerSection.textContent.includes('Ceylon Logistics Ltd'));
    assert.ok(customerSection.textContent.includes('CUST-012'));
    assert.ok(customerSection.textContent.includes('88 Kandy Road, Kiribathgoda'));
    assert.ok(customerSection.textContent.includes('+94 11 234 5678'));

    const returnDetailsSection = summaryCard.querySelector('.invoice-header-context');
    assert.ok(returnDetailsSection.textContent.includes('SR-2026-0777'));
    assert.ok(returnDetailsSection.textContent.includes('CRN-2026-0777'));
    assert.ok(returnDetailsSection.textContent.includes('2026-11-19'));

    const creditValueSection = summaryCard.querySelector('.invoice-header-payment');
    assert.ok(creditValueSection.textContent.includes('Available Credit Balance'));
    assert.ok(creditValueSection.textContent.includes('12,500.00'));

    // 3. Remarks / Reason in Header
    const headerBlock = popup.querySelector('.invoice-popup-header-block');
    const notesAside = headerBlock.querySelector('.invoice-document-notes');
    assert.ok(notesAside, 'Notes aside must be in header block');
    assert.ok(notesAside.textContent.includes('Customer accepted credit note for next billing cycle'));

    // 4. Single-Line Actions Bar
    const actionsBar = popup.querySelector('.invoice-document-actions');
    assert.ok(actionsBar, 'Actions bar must exist');
    const printBtn = actionsBar.querySelector('.purchase-inspection-table-print');
    assert.ok(printBtn, 'Print button must exist');
    await act(async () => printBtn.click());
    assert.equal(printed, true, 'Print handler must be triggered');

    // 5. Line Items Table
    const tableHeader = popup.querySelector('.sales-return-line-items-header h4');
    assert.ok(tableHeader.textContent.includes('RETURNED PRODUCT ITEMS (1)'));

    const row = popup.querySelector('tbody tr');
    assert.ok(row.textContent.includes('Wheel Bearing Hub'));
    assert.ok(row.textContent.includes('WHL-101'));
    assert.ok(row.textContent.includes('INV-2026-0100'));

    // 6. Bottom Totals Summary
    const totalsCard = popup.querySelector('.invoice-merged-totals');
    assert.ok(totalsCard, 'Bottom totals card must exist');
    assert.ok(totalsCard.textContent.includes('Total Return Amount'));
    assert.ok(totalsCard.textContent.includes('12,500.00'));

    // 7. Close Button & Escape Key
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
