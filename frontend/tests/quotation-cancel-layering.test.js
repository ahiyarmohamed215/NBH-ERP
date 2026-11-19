import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('clicking Cancel Quotation in details popup opens cancellation dialog in front (z-index 2000)', async () => {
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
    const apis = await server.ssrLoadModule('/src/api/apiClient.js');
    for (const [name, api] of Object.entries(apis)) {
      if (name.endsWith('Api') && api && typeof api === 'object') {
        for (const method of Object.keys(api)) {
          if (typeof api[method] === 'function') api[method] = async () => ({ data: [] });
        }
      }
    }

    localStorage.setItem(
      'nbh_token',
      `test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.sig`
    );

    apis.authApi.getMe = async () => ({
      data: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: ['SALES_CREATE', 'QUOTATION_MANAGE', 'SALES_VIEW'] },
    });

    const sampleQuotations = [
      {
        id: 101,
        quotationNumber: 'QT-2026-0001',
        quotationNo: 'QT-2026-0001',
        customerName: 'Apex Motors Ltd',
        customerId: 1,
        quotationDate: '2026-10-20',
        validUntil: '2026-11-20',
        subtotal: 9000,
        discountAmount: 500,
        taxAmount: 0,
        totalAmount: 8500,
        status: 'PENDING',
        items: [
          { id: 1, productId: 10, productSku: 'BDR-100', productName: 'Brake Disc Rotor', quantity: 2, unitPrice: 4500, discountRate: 5.56, discountAmount: 500, totalPrice: 8500 },
        ],
      },
    ];

    apis.quotationApi.search = async () => ({ data: { content: sampleQuotations } });
    apis.quotationApi.getById = async () => ({ data: sampleQuotations[0] });

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: QuotationView } = await server.ssrLoadModule('/src/views/QuotationView.jsx');

    await act(async () =>
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            ToastProvider,
            null,
            React.createElement(QuotationView, {})
          )
        )
      )
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve, 80)));

    // 1. Open the Quotation inspection popup
    const firstRow = host.querySelector('tbody tr');
    assert.ok(firstRow, 'Table row must be present');
    await act(async () => firstRow.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    const modal = host.querySelector('.purchase-inspection.quotation-inspection');
    assert.ok(modal, 'Quotation inspection modal must be open');

    const quotationBackdrop = host.querySelector('.modal-backdrop.invoice-view-backdrop') || host.querySelector('.modal-backdrop');
    assert.ok(quotationBackdrop, 'Quotation modal backdrop must be present');

    // 2. Click "Cancel Quotation" button inside the modal
    const cancelModalBtn = [...modal.querySelectorAll('button')].find((b) => b.textContent.includes('Cancel Quotation'));
    assert.ok(cancelModalBtn, 'Cancel Quotation button must be present in modal');

    await act(async () => cancelModalBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    // 3. Verify the Status Change dialog is now mounted
    const statusDialog = host.querySelector('.supplier-status-dialog');
    assert.ok(statusDialog, 'Cancellation dialog must be mounted');

    // 4. Verify the status change backdrop is present with zIndex 2000
    const statusBackdrop = host.querySelector('.purchasing-status-backdrop');
    assert.ok(statusBackdrop, 'Purchasing status backdrop with .purchasing-status-backdrop must be present');
    assert.equal(statusBackdrop.style.zIndex, '2000', 'Status dialog backdrop must have z-index 2000');

    // 5. Verify the dialog title and content
    assert.ok(statusDialog.textContent.includes('Cancel Quotation'), 'Dialog title must include Cancel Quotation');
    assert.ok(statusDialog.textContent.includes('QT-2026-0001'), 'Dialog must show quotation number');

    const textarea = statusDialog.querySelector('textarea');
    assert.ok(textarea, 'Mandatory cancellation reason textarea must be rendered');

    const confirmBtn = statusDialog.querySelector('.supplier-status-confirm');
    assert.ok(confirmBtn, 'Confirm status change button must be present');
    assert.equal(confirmBtn.textContent.trim(), 'Cancel Quotation', 'Confirm button label should be Cancel Quotation');
  } finally {
    await act(async () => root.unmount());
    await server.close();
  }
});
