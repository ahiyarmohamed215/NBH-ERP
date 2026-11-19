import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('quotation product dropdown does not show barcode or pcs', async () => {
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

    const sampleProducts = [
      {
        id: 10,
        name: 'Brake Disc Rotor Premium',
        sku: 'BDR-100',
        barcode: '8901234567890',
        brandName: 'Bosch',
        categoryName: 'Braking',
        sellingPrice: 4500,
        costPrice: 3200,
        availableQuantity: 25,
        unitOfMeasure: 'PCS',
      },
    ];

    apis.productApi.searchActive = async () => ({ data: sampleProducts });
    apis.quotationApi.search = async () => ({ data: { content: [] } });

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
            React.createElement(QuotationView)
          )
        )
      )
    );

    // Wait for initial load
    await act(async () => new Promise((resolve) => setTimeout(resolve, 80)));

    // Click "New Quotation" to enter the quotation creation workstation
    const newQuotationBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('New Quotation'));
    assert.ok(newQuotationBtn, 'New Quotation button must be present');
    await act(async () => newQuotationBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    // Focus / type in product search input to trigger dropdown
    const productInput = host.querySelector('.quotation-search-bar input');
    assert.ok(productInput, 'Product search input should exist in workstation');

    await act(async () => {
      productInput.focus();
      productInput.value = 'Brake';
      productInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });

    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    const dropdown = host.querySelector('.quotation-pos-dropdown');
    assert.ok(dropdown, 'Quotation product dropdown should be open');

    const row = dropdown.querySelector('.quotation-pos-row');
    assert.ok(row, 'At least one product row should be rendered in dropdown');

    // Verify row displays name, sku, price
    assert.match(row.textContent, /Brake Disc Rotor Premium/);
    assert.match(row.textContent, /BDR-100/);
    assert.match(row.textContent, /4,500\.00/);

    // Verify barcode is NOT shown in dropdown
    assert.doesNotMatch(row.textContent, /Barcode/i, 'Dropdown row must not contain label Barcode');
    assert.doesNotMatch(row.textContent, /8901234567890/, 'Dropdown row must not display the barcode value');

    // Verify pcs / unit of measure badge is NOT shown in dropdown
    const uomBadge = row.querySelector('.quotation-pos-row-uom');
    assert.equal(uomBadge, null, 'Dropdown row must not contain .quotation-pos-row-uom');
    assert.doesNotMatch(row.querySelector('.quotation-pos-row-title').textContent, /PCS/i, 'Dropdown title must not contain PCS');
  } finally {
    await server.close();
    act(() => root.unmount());
    host.remove();
  }
});
