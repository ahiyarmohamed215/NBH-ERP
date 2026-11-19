import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('QuotationDetailsModal renders with corporate letterhead, 3-column details summary, and invoice bill styling', async () => {
  const window = new Window();
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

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
    const { default: QuotationDetailsModal } = await server.ssrLoadModule('/src/components/QuotationDetailsModal.jsx');

    const sampleQuotation = {
      id: 501,
      quotationNumber: 'QT-2026-9999',
      quotationNo: 'QT-2026-9999',
      customerName: 'Prime Logistics Hub',
      customerCode: 'CUST-PLH-01',
      customerPhone: '0779998888',
      customerEmail: 'prime@logistics.com',
      customerAddress: '45 Harbour Road, Colombo 01',
      quotationDate: '2026-11-15',
      validUntil: '2026-12-15T18:00:00',
      createdBy: 'sales-rep-kamal',
      subtotal: 15000,
      discountAmount: 1500,
      taxAmount: 0,
      totalAmount: 13500,
      status: 'PENDING',
      notes: 'Prices valid for 30 days. Delivery within 3 business days of confirmation.',
      terms: 'Payment terms: Net 30 days upon invoice delivery.',
      items: [
        {
          id: 1,
          productId: 101,
          productSku: 'TYRE-HEAVY-100',
          productName: 'Heavy Duty Truck Radial Tyre',
          quantity: 4,
          unitPrice: 3750,
          discountAmount: 1500,
          discountRate: 10,
          totalPrice: 13500,
        },
      ],
    };

    let printed = false;
    let edited = false;
    let cancelled = false;
    let closed = false;

    await act(async () =>
      root.render(
        React.createElement(QuotationDetailsModal, {
          quotation: sampleQuotation,
          onClose: () => { closed = true; },
          onPrint: () => { printed = true; },
          onEdit: () => { edited = true; },
          onCancel: () => { cancelled = true; },
          canManage: true,
        })
      )
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    // 1. Verify modal shell and invoice classes
    const popup = host.querySelector('.invoice-details-popup');
    assert.ok(popup, 'Must have .invoice-details-popup class');
    assert.ok(popup.classList.contains('quotation-details-popup'), 'Must have .quotation-details-popup class');

    // 2. Verify Corporate Letterhead
    const letterhead = popup.querySelector('.invoice-popup-letterhead');
    assert.ok(letterhead, 'Letterhead element must exist');
    assert.equal(letterhead.querySelector('.invoice-letterhead-logo').textContent.trim(), 'NBH');
    assert.ok(letterhead.textContent.includes('NBH ENTERPRISE'));
    assert.ok(letterhead.textContent.includes('Direct Import & Distribution'));
    assert.ok(letterhead.textContent.includes('Customer quotation'));
    assert.ok(letterhead.textContent.includes('QT-2026-9999'));

    // 3. Verify StatusBadge in identity
    const statusBadge = letterhead.querySelector('.erp-status-badge');
    assert.ok(statusBadge, 'StatusBadge must be present in letterhead');
    assert.ok(statusBadge.textContent.includes('PENDING'));

    // 4. Verify 3-column Details Summary Card (Customer Details, Quotation Details, Quotation Value)
    const summaryCard = popup.querySelector('.invoice-header-summary');
    assert.ok(summaryCard, '3-column .invoice-header-summary card must exist');

    // Section 1: Customer Details
    const customerSection = summaryCard.querySelector('.invoice-header-customer');
    assert.ok(customerSection, 'Customer section must exist');
    assert.ok(customerSection.textContent.includes('Prime Logistics Hub'));
    assert.ok(customerSection.textContent.includes('CUST-PLH-01'));
    assert.ok(customerSection.textContent.includes('0779998888'));
    assert.ok(customerSection.textContent.includes('prime@logistics.com'));
    assert.ok(customerSection.textContent.includes('45 Harbour Road, Colombo 01'));

    // Section 2: Quotation Details
    const contextSection = summaryCard.querySelector('.invoice-header-context');
    assert.ok(contextSection, 'Quotation context section must exist');
    assert.ok(contextSection.textContent.includes('sales-rep-kamal'));
    assert.ok(contextSection.textContent.includes('2026-11-15'));
    assert.ok(contextSection.textContent.includes('2026-12-15'));

    // Section 3: Quotation Value
    const paymentSection = summaryCard.querySelector('.invoice-header-payment');
    assert.ok(paymentSection, 'Quotation value section must exist');
    assert.ok(paymentSection.textContent.includes('Total Estimated Amount'));
    assert.ok(paymentSection.textContent.includes('LKR 13500.00'));
    assert.ok(paymentSection.textContent.includes('LKR 15000.00'));
    assert.ok(paymentSection.textContent.includes('- LKR 1500.00'));

    // 5. Verify Actions Bar with Cancel Quotation, Edit Quotation, and Print in same line
    const actionsBar = popup.querySelector('.invoice-document-actions');
    assert.ok(actionsBar, 'Action buttons bar must exist');
    const detailActions = actionsBar.querySelector('.purchase-inspection-detail-actions');
    assert.ok(detailActions, 'purchase-inspection-detail-actions container must exist');

    const printBtn = actionsBar.querySelector('.purchase-inspection-table-print');
    assert.ok(printBtn, 'Print button must exist');
    await act(async () => printBtn.click());
    assert.equal(printed, true, 'Print handler must be triggered');

    const editBtn = [...actionsBar.querySelectorAll('button')].find((b) => b.textContent.includes('Edit Quotation'));
    assert.ok(editBtn, 'Edit Quotation button must exist');
    await act(async () => editBtn.click());
    assert.equal(edited, true, 'Edit handler must be triggered');

    const cancelBtn = [...actionsBar.querySelectorAll('button')].find((b) => b.textContent.includes('Cancel Quotation'));
    assert.ok(cancelBtn, 'Cancel Quotation button must exist');
    await act(async () => cancelBtn.click());
    assert.equal(cancelled, true, 'Cancel handler must be triggered');

    // Verify all 3 buttons are inside the actions container and search bar is removed
    const actionButtons = detailActions.querySelectorAll('button');
    assert.equal(actionButtons.length, 3, 'Exactly 3 action buttons (Cancel, Edit, Print) in action bar');
    assert.equal(popup.querySelector('input[type="search"]'), null, 'Search bar must be removed');

    // 6. Verify Quoted Line Items Table
    const tableHeading = [...popup.querySelectorAll('th.erp-table-heading')].map((th) => th.textContent.trim());
    assert.ok(tableHeading.includes('PRODUCT'));
    assert.ok(tableHeading.includes('QUANTITY'));
    assert.ok(tableHeading.includes('UNIT PRICE'));
    assert.ok(tableHeading.includes('LINE SUBTOTAL'));
    assert.ok(tableHeading.includes('LINE DISCOUNT %'));
    assert.ok(tableHeading.includes('LINE TOTAL'));

    const tableText = popup.querySelector('table.erp-table').textContent;
    assert.ok(tableText.includes('TYRE-HEAVY-100'));
    assert.ok(tableText.includes('Heavy Duty Truck Radial Tyre'));
    assert.ok(tableText.includes('4'));
    assert.ok(tableText.includes('3750.00'));
    assert.ok(tableText.includes('15000.00'));
    assert.ok(tableText.includes('10%'));
    assert.ok(tableText.includes('- LKR 1500.00'));
    assert.ok(tableText.includes('13500.00'));

    // 7. Verify Bottom Totals Summary
    const totalsCard = popup.querySelector('.invoice-summary-card');
    assert.ok(totalsCard, 'Bottom totals card must exist');
    assert.ok(totalsCard.textContent.includes('Subtotal'));
    assert.ok(totalsCard.textContent.includes('LKR 15000.00'));
    assert.ok(totalsCard.textContent.includes('Discount'));
    assert.ok(totalsCard.textContent.includes('- LKR 1500.00'));
    assert.ok(totalsCard.textContent.includes('Total Amount'));
    assert.ok(totalsCard.textContent.includes('LKR 13500.00'));

    // 8. Verify Notes and Terms (located in header block)
    const headerBlock = popup.querySelector('.invoice-popup-header-block');
    assert.ok(headerBlock, 'Header block must exist');
    const notesAside = headerBlock.querySelector('.invoice-document-notes');
    assert.ok(notesAside, 'Notes element must exist inside header block');
    assert.ok(notesAside.textContent.includes('Prices valid for 30 days'));
    assert.ok(notesAside.textContent.includes('Payment terms: Net 30 days'));

    // 9. Verify Close button
    const closeBtn = popup.querySelector('.invoice-details-close');
    assert.ok(closeBtn, 'Close button must exist in header');
    await act(async () => closeBtn.click());
    assert.equal(closed, true, 'Close handler must be called');

    // 10. Verify Escape key
    closed = false;
    await act(async () => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' })));
    assert.equal(closed, true, 'Escape key must trigger close');

  } finally {
    await act(async () => root.unmount());
    await server.close();
  }
});
