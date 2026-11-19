import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('quotation customer column displays customer name and address', async () => {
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

    const sampleCustomers = [
      { id: 1, customerCode: 'CUST-001', name: 'Apex Motors Ltd', address: 'No 45, Baseline Road, Colombo 09' },
    ];

    const sampleQuotations = [
      {
        id: 101,
        quotationNumber: 'QT-2026-0001',
        quotationNo: 'QT-2026-0001',
        customerName: 'Apex Motors Ltd',
        customerId: 1,
        customerAddress: 'No 45, Baseline Road, Colombo 09',
        quotationDate: '2026-10-20',
        validUntil: '2026-11-20',
        subtotal: 9000,
        discountAmount: 500,
        taxAmount: 0,
        totalAmount: 8500,
        status: 'PENDING',
        items: [],
      },
      {
        id: 102,
        quotationNumber: 'QT-2026-0002',
        quotationNo: 'QT-2026-0002',
        customerName: 'Walk-in Client',
        customerId: null,
        customerAddress: '77 Galle Road, Dehiwala',
        quotationDate: '2026-10-22',
        validUntil: '2026-11-22',
        subtotal: 3000,
        discountAmount: 0,
        taxAmount: 0,
        totalAmount: 3000,
        status: 'CREATED',
        items: [],
      },
      {
        id: 103,
        quotationNumber: 'QT-2026-0003',
        quotationNo: 'QT-2026-0003',
        customerName: 'No Address Customer',
        customerId: null,
        customerAddress: null,
        quotationDate: '2026-10-25',
        validUntil: '2026-11-25',
        subtotal: 1000,
        discountAmount: 0,
        taxAmount: 0,
        totalAmount: 1000,
        status: 'DRAFT',
        items: [],
      },
    ];

    apis.customerApi.search = async () => ({ data: sampleCustomers });
    apis.quotationApi.search = async () => ({ data: { content: sampleQuotations } });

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

    const rows = host.querySelectorAll('tbody tr');
    assert.equal(rows.length, 3, 'Must render 3 quotation rows');

    // Row 1: Apex Motors Ltd + Address
    const row1CustomerCell = rows[0].querySelector('td:nth-child(2)');
    assert.ok(row1CustomerCell.textContent.includes('Apex Motors Ltd'), 'Row 1 has customer name');
    assert.ok(row1CustomerCell.textContent.includes('No 45, Baseline Road, Colombo 09'), 'Row 1 has customer address');
    const row1AddressSub = row1CustomerCell.querySelector('.quotation-customer-address-sub');
    assert.ok(row1AddressSub, 'Row 1 has .quotation-customer-address-sub');

    // Row 2: Walk-in Client + Walk-in Address
    const row2CustomerCell = rows[1].querySelector('td:nth-child(2)');
    assert.ok(row2CustomerCell.textContent.includes('Walk-in Client'), 'Row 2 has customer name');
    assert.ok(row2CustomerCell.textContent.includes('77 Galle Road, Dehiwala'), 'Row 2 has walk-in address');
    const row2AddressSub = row2CustomerCell.querySelector('.quotation-customer-address-sub');
    assert.ok(row2AddressSub, 'Row 2 has .quotation-customer-address-sub');

    // Row 3: No address customer
    const row3CustomerCell = rows[2].querySelector('td:nth-child(2)');
    assert.ok(row3CustomerCell.textContent.includes('No Address Customer'), 'Row 3 has customer name');
    const row3AddressSub = row3CustomerCell.querySelector('.quotation-customer-address-sub');
    assert.equal(row3AddressSub, null, 'Row 3 has no address element when address is absent');
  } finally {
    await act(async () => root.unmount());
    await server.close();
  }
});
