import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('HeldInvoiceDialog renders preview totals and allows submitting confirmed packing and discount options', async () => {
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
    const { default: Dialog } = await server.ssrLoadModule('/src/components/HeldInvoiceDialog.jsx');
    let submitted = null;
    const props = {
      preview: {
        customerName: 'Colombo Auto Mart',
        sourceBillIds: [1, 2],
        sourceBills: ['HLD-001', 'HLD-002'],
        date: '2026-10-22',
        totalAmount: 45000,
        items: [
          { productName: 'Piston Ring', productSku: 'PR-101', warehouseName: 'Main WH', quantity: 2, unitPrice: 15000, totalPrice: 30000 },
          { productName: 'Brake Pad', productSku: 'BP-202', warehouseName: 'East WH', quantity: 3, unitPrice: 5000, totalPrice: 15000 },
        ],
      },
      onClose: () => {},
      onConfirm: (packing) => {
        submitted = packing;
      },
    };

    await act(async () => root.render(React.createElement(Dialog, props)));
    const form = document.querySelector('[role="dialog"]');
    assert.ok(form, 'HeldInvoiceDialog should render dialog');
    assert.match(form.textContent, /Colombo Auto Mart/);
    assert.match(form.textContent, /45000/);

    const submitBtn = form.querySelector('[type="submit"]');
    assert.ok(submitBtn, 'Submit button exists');
    await act(async () => {
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
    assert.ok(submitted, 'Submit successfully invoked onConfirm');
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});

test('Only pending delivery invoices have edit action and clicking edit navigates to invoice create page', async () => {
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
      data: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: ['SALES_VIEW', 'SALES_EDIT'] },
    });

    const sampleInvoices = [
      {
        id: 101,
        invoiceNumber: 'INV-2026-0001',
        customerName: 'Customer One',
        customerId: 1,
        invoiceDate: '2026-10-18T10:00:00',
        paymentMethod: '',
        cashDiscountAmount: 100,
        paymentType: 'CASH',
        netTotal: 5000,
        paidAmount: 5000,
        balanceAmount: 0,
        status: 'PAID',
        paymentStatus: 'PAID',
        deliveryStatus: 'DELIVERED',
        items: [{ id: 1, code: 'SKU-1', name: 'Widget 1', quantity: 2, unitPrice: 2500, totalPrice: 5000 }],
      },
      {
        id: 102,
        invoiceNumber: 'INV-2026-0002',
        customerName: 'Customer Two',
        customerId: 2,
        invoiceDate: '2026-10-19T11:00:00',
        paymentMethod: 'Card',
        notes: 'Held bills: OH-001, OH-002\nHandle with care',
        paymentType: 'CARD',
        netTotal: 3000,
        paidAmount: 0,
        balanceAmount: 3000,
        status: 'COMPLETED',
        paymentStatus: 'PENDING',
        deliveryStatus: 'PENDING',
        items: [{ id: 2, code: 'SKU-2', name: 'Widget 2', quantity: 1, unitPrice: 3000, totalPrice: 3000 }],
      },
    ];

    apis.salesApi.search = async () => ({ data: { content: sampleInvoices } });
    apis.salesApi.getById = async (id) => ({
      data: sampleInvoices.find((inv) => inv.id === Number(id)) || sampleInvoices[0],
    });

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: InvoicingHub } = await server.ssrLoadModule('/src/views/InvoicingHub.jsx');

    await act(async () =>
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            ToastProvider,
            null,
            React.createElement(InvoicingHub, { activeSubTab: 'sales' })
          )
        )
      )
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    const rows = host.querySelectorAll('tbody tr');
    assert.equal(rows.length, 2, 'Should display 2 invoice rows');

    // Row 0 (INV-2026-0002) is PENDING delivery -> Edit button exists
    const editBtnPending = rows[0].querySelector('button[aria-label="Edit Invoice"]');
    assert.ok(editBtnPending, 'Edit Invoice button should exist on pending delivery row');

    // Row 1 (INV-2026-0001) is DELIVERED -> Edit button does not exist
    const editBtnDelivered = rows[1].querySelector('button[aria-label="Edit Invoice"]');
    assert.equal(editBtnDelivered, null, 'Edit Invoice button must not exist on delivered row');

    // Clicking edit navigates to Create Invoice page
    await act(async () => {
      editBtnPending.click();
    });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    const createTitle = host.querySelector('#onhold-invoice-title');
    assert.ok(createTitle, 'Create Invoice workspace should be open after clicking edit');
    assert.equal(createTitle.textContent, 'Create Invoice');
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});
