import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';
import { GRN_SHEET_HEADERS, createGrnTemplate, readGrnWorkbook } from '../src/utils/grnSpreadsheet.js';

test('GRN Excel template only has 4 product columns with plain header, and uploading populates table with auto MP% and selling price', async () => {
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] }
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);

  try {
    const products = [
      { id: 10, name: 'Sample Item A', sku: 'SKU-A', costPrice: 50, markupPercent: 20, brandMarkupPercent: 20 },
      { id: 20, name: 'Sample Item B', sku: 'SKU-B', costPrice: 100, markupPercent: 30, brandMarkupPercent: 30 }
    ];

    // 1. Verify Excel template generation
    assert.deepEqual(GRN_SHEET_HEADERS, ['Product code', 'Product name', 'Received qty', 'Unit cost']);
    const templateBuffer = await createGrnTemplate(products);
    const parsedRows = await readGrnWorkbook(templateBuffer);
    assert.deepEqual(parsedRows[0], ['Product code', 'Product name', 'Received qty', 'Unit cost']);
    assert.equal(parsedRows.length, 3);
    assert.equal(parsedRows[1][0], 'SKU-A');
    assert.equal(parsedRows[1][1], 'Sample Item A');
    assert.equal(parsedRows[1][3], '50');
    assert.equal(parsedRows[2][0], 'SKU-B');
    assert.equal(parsedRows[2][1], 'Sample Item B');
    assert.equal(parsedRows[2][3], '100');

    // 2. Load GrnView and simulate full flow
    const { default: GrnView } = await server.ssrLoadModule('/src/views/GrnView.jsx');
    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const apis = await server.ssrLoadModule('/src/api/apiClient.js');

    let createdPayload = null;
    apis.grnApi.search = async () => ({ data: { content: [] } });
    apis.grnApi.create = async (payload) => {
      createdPayload = payload;
      return { data: { id: 99, grnNumber: 'GRN-2026-000099', status: 'DRAFT' } };
    };
    apis.supplierApi.getActive = async () => ({ data: [{ id: 7, name: 'Acme Supplier' }] });
    apis.productApi.getProducts = async () => ({ data: { content: products } });
    apis.brandApi.getActive = async () => ({ data: [] });
    apis.inventoryApi.getWarehouses = async () => ({ data: [{ id: 1, name: 'Central' }] });

    await act(async () => {
      root.render(
        React.createElement(AuthProvider, null,
          React.createElement(ToastProvider, null,
            React.createElement(GrnView)
          )
        )
      );
    });

    // Click New Goods Received button or Upload Sheet
    const newGrnBtn = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Goods Received') || b.textContent.includes('New GRN'));
    if (newGrnBtn) await act(async () => newGrnBtn.click());

    // Open upload modal
    const uploadBtn = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Upload Sheet'));
    assert.ok(uploadBtn, 'Upload Sheet button exists');
    await act(async () => uploadBtn.click());

    // Simulate uploading a 4-column CSV file with product quantities
    const fileInput = host.querySelector('input[type="file"]');
    assert.ok(fileInput, 'File input exists');
    const csvContent = 'Product code,Product name,Received qty,Unit cost\nSKU-A,Sample Item A,4,50\nSKU-B,Sample Item B,8,100';
    Object.defineProperty(fileInput, 'files', {
      configurable: true,
      value: [{ name: 'grn_import.csv', text: async () => csvContent }]
    });

    await act(async () => {
      fileInput.dispatchEvent(new window.Event('change', { bubbles: true }));
      await new Promise(resolve => setTimeout(resolve, 150));
    });

    // Verify products table populated with 2 rows
    const rows = host.querySelectorAll('.grn-table-scroll tbody tr');
    assert.equal(rows.length, 2, 'Two product items added to received items table');

    // Verify row 1: SKU-A, qty 4, cost 50, auto MP% 20%, auto selling price 60
    assert.ok(rows[0].textContent.includes('SKU-A'), 'Row 1 displays SKU-A');
    assert.ok(rows[0].textContent.includes('4'), 'Row 1 displays quantity 4');
    assert.ok(rows[0].textContent.includes('50.00'), 'Row 1 displays unit cost 50.00');
    assert.ok(rows[0].textContent.includes('20.00%'), 'Row 1 displays auto MP% 20.00%');
    assert.ok(rows[0].textContent.includes('60.00'), 'Row 1 displays auto selling price 60.00');

    // Verify row 2: SKU-B, qty 8, cost 100, auto MP% 30%, auto selling price 130
    assert.ok(rows[1].textContent.includes('SKU-B'), 'Row 2 displays SKU-B');
    assert.ok(rows[1].textContent.includes('8'), 'Row 2 displays quantity 8');
    assert.ok(rows[1].textContent.includes('100.00'), 'Row 2 displays unit cost 100.00');
    assert.ok(rows[1].textContent.includes('30.00%'), 'Row 2 displays auto MP% 30.00%');
    assert.ok(rows[1].textContent.includes('130.00'), 'Row 2 displays auto selling price 130.00');

    // Verify remarks field and enter notes manually
    const remarksTextarea = host.querySelector('textarea[name="remarks"]');
    assert.ok(remarksTextarea, 'Remarks textarea exists in workstation');
    await act(async () => {
      remarksTextarea.value = 'Manual delivery notes from driver';
      remarksTextarea.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    assert.equal(host.querySelector('textarea[name="remarks"]').value, 'Manual delivery notes from driver');
  } finally {
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 5500)); });
    await act(async () => { await window.happyDOM.waitUntilComplete(); root.unmount(); });
    await server.close();
    await window.happyDOM.close();
  }
});
