import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('when product has no invoice reason is No invoice; when product has an invoice and is rejected it shows invoice details/amounts and user selects a real reason', async () => {
 const window = new Window();
 Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
 const { createRoot } = await import('react-dom/client');
 const host = document.createElement('div');
 document.body.append(host);
 const root = createRoot(host);
 const server = await createServer({
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] }
 });

 try {
  const { customerApi, salesReturnApi } = await server.ssrLoadModule('/src/api/apiClient.js');
  customerApi.getAll = async () => ({ data: [{ id: 1, name: 'Customer One', address: 'Main Road' }] });
  salesReturnApi.getReasons = async () => ({
   data: [{ id: 1, name: 'Wrong item' }, { id: 2, name: 'Damaged packaging' }]
  });
  salesReturnApi.eligibleLines = async () => ({
   data: [{
    invoiceId: 10,
    invoiceItemId: 101,
    invoiceNumber: 'INV-2026-0010',
    invoiceDate: '2026-11-05',
    productId: 55,
    productName: 'Invoiced Brake Disc',
    productSku: 'IBD-55',
    availableQuantity: 4,
    soldQuantity: 4,
    unitPrice: 2500,
    posDiscountRate: 0,
    posDiscountAmount: 0,
    invoiceDiscountRate: 10,
    cashDiscountRate: 0,
    netUnitAmount: 2250
   }]
  });
  salesReturnApi.searchProducts = async (q) => ({
   data: [
    { id: 99, name: 'Uninvoiced Gear', sku: 'UIG-99' }
   ]
  });

  const { default: Workspace } = await server.ssrLoadModule('/src/components/SalesReturnWorkspace.jsx');
  const get = label => document.querySelector(`[aria-label="${label}"]`);
  const fill = async (label, value) => act(async () => {
   const input = get(label);
   Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
   input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  const button = text => [...host.querySelectorAll('button')].find(node => node.textContent.trim() === text);
  const choose = async (label, value) => {
   const trigger = get(label);
   if (trigger && trigger.getAttribute('aria-expanded') !== 'true') {
    await act(async () => trigger.click());
   }
   await act(async () => {
    const opt = document.querySelector(`[role="option"][data-value="${value}"]`);
    if (opt) opt.click();
   });
  };

  await act(async () => root.render(React.createElement(Workspace, { initialCustomerId: 1, onClose: () => {}, onSaved: () => {} })));
  await act(async () => new Promise(resolve => setTimeout(resolve, 80)));

  // 1. Select the invoiced product
  await act(async () => get('Search returned product').focus());
  await act(async () => [...document.querySelectorAll('#return-product-results [role="option"]')].find(node => node.textContent.includes('Invoiced Brake Disc')).click());

  // Verify that for an invoiced product:
  // - "No invoice" is NOT present in the reason options
  await act(async () => get('Sales return reason').click());
  const reasonOptions = [...document.querySelectorAll('#sales-return-product-reason [role="option"]')].map(o => o.getAttribute('data-value'));
  assert.equal(reasonOptions.includes('No invoice'), false, 'Reason dropdown must NOT contain "No invoice" when product has an invoice');

  // Change condition to REJECTED (rejecting an invoiced product)
  await choose('Returned product condition', 'REJECTED');
  await fill('Return quantity', '2');

  // Verify that the Source Invoice preview shows the invoice card and amounts even when REJECTED!
  const invoicePreview = host.querySelector('.sales-return-source-preview');
  assert.ok(invoicePreview.textContent.includes('INV-2026-0010'), 'Invoice number must be shown in preview');
  assert.ok(invoicePreview.textContent.includes('2026-11-05'), 'Invoice date must be shown in preview');
  assert.ok(invoicePreview.textContent.includes('2,500.00'), 'Unit price must be shown in preview');
  assert.ok(invoicePreview.textContent.includes('4,500.00'), 'Total return amount must be shown in preview (2 * 2250)');
  assert.equal(invoicePreview.textContent.includes('No Credit'), false, 'Should not replace invoice details with No Credit when invoice exists');

  // Verify user selects a real reason
  await choose('Sales return reason', 'Wrong item');
  await act(async () => button('Add Product').click());

  // Verify the table columns match exactly: Product Name / Code, Qty, Discount, Total, Condition, Action
  const tableHeadings = [...host.querySelectorAll('.sales-return-product-table thead th')].map(th => th.textContent.trim());
  assert.deepEqual(tableHeadings, ['Product Name / Code', 'Qty', 'Discount', 'Total', 'Condition', 'Action']);

  // Verify the product row in the items table displays product, qty, total, condition, actions
  const invoicedRow = host.querySelector('.sales-return-items tbody tr');
  assert.ok(invoicedRow.textContent.includes('Invoiced Brake Disc'), 'Product name must be present');
  assert.ok(invoicedRow.textContent.includes('2'), 'Return quantity must be shown in table');
  assert.ok(invoicedRow.textContent.includes('4,500.00'), 'Return amount must be shown in table');
  assert.ok(invoicedRow.textContent.includes('Rejected'), 'Condition badge must be shown in table');

  // Verify clicking the row displays invoice details (invoice number, date, amount) in the modal
  await act(async () => invoicedRow.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
  const detailsModal = host.querySelector('[aria-label="Return product details"]');
  assert.ok(detailsModal, 'Details modal should open on clicking row');
  assert.ok(detailsModal.textContent.includes('INV-2026-0010'), 'Invoice number must be shown in details modal');
  assert.ok(detailsModal.textContent.includes('2026-11-05'), 'Invoice date must be shown in details modal');
  await act(async () => host.querySelector('.sales-return-details-dialog button[aria-label="Close return product details"]').click());

  // 2. Now search and select the uninvoiced product
  await fill('Search returned product', 'Uninvoiced');
  await act(async () => new Promise(resolve => setTimeout(resolve, 300)));
  await act(async () => [...document.querySelectorAll('#return-product-results [role="option"]')].find(node => node.textContent.includes('Uninvoiced Gear')).click());

  // Verify for uninvoiced product:
  // - Warning indicates no invoice found
  assert.match(host.textContent, /No invoice found/);
  // - Condition is automatically REJECTED
  assert.equal(get('Returned product condition').textContent.includes('Rejected'), true);
  // - Reason is automatically "No invoice"
  assert.equal(get('Sales return reason').textContent.includes('No invoice'), true);

  await fill('Return quantity', '1');
  await act(async () => button('Add Product').click());

  // Verify 2 rows in the items table now
  const rows = host.querySelectorAll('.sales-return-items tbody tr');
  assert.equal(rows.length, 2, 'Should have 2 rows');

  // The second row (uninvoiced) shows 'Uninvoiced Gear', qty 1, Rejected condition
  const uninvoicedRow = rows[1];
  assert.ok(uninvoicedRow.textContent.includes('Uninvoiced Gear'));
  assert.ok(uninvoicedRow.textContent.includes('1'));
  assert.ok(uninvoicedRow.textContent.includes('Rejected'));

 } finally {
  await act(async () => root.unmount());
  await server.close();
  await window.happyDOM.close();
  for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
 }
});
