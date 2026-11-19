import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('clicking view invoice inside return product inspection popup opens InvoiceViewModal on top with higher z-index', async () => {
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
      data: [{ id: 1, name: 'Wrong item' }]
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
    salesReturnApi.invoiceDetails = async () => ({
      data: {
        id: 10,
        invoiceNumber: 'INV-2026-0010',
        invoiceDate: '2026-11-05',
        customerName: 'Customer One',
        items: [{
          productName: 'Invoiced Brake Disc',
          quantity: 4,
          unitPrice: 2500,
          totalPrice: 10000
        }],
        netTotal: 9000
      }
    });

    const { default: Workspace } = await server.ssrLoadModule('/src/components/SalesReturnWorkspace.jsx');
    const get = label => document.querySelector(`[aria-label="${label}"]`);
    const fill = async (label, value) => act(async () => {
      const input = get(label);
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    const button = text => [...host.querySelectorAll('button')].find(node => node.textContent.trim() === text);

    await act(async () => root.render(React.createElement(Workspace, { initialCustomerId: 1, onClose: () => {}, onSaved: () => {} })));
    await act(async () => new Promise(resolve => setTimeout(resolve, 80)));

    // Select the invoiced product
    await act(async () => get('Search returned product').focus());
    await act(async () => [...document.querySelectorAll('#return-product-results [role="option"]')].find(node => node.textContent.includes('Invoiced Brake Disc')).click());

    // Fill return quantity and select reason
    await fill('Return quantity', '2');
    const reasonTrigger = get('Sales return reason');
    await act(async () => reasonTrigger.click());
    await act(async () => {
      const opt = document.querySelector('[role="option"][data-value="Wrong item"]');
      if (opt) opt.click();
    });

    // Add product to table
    await act(async () => button('Add Product').click());

    // Click the product row in the table to open ReturnProductDetailsModal
    const invoicedRow = host.querySelector('.sales-return-items tbody tr');
    assert.ok(invoicedRow, 'Product row must be in the items table');
    await act(async () => invoicedRow.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));

    const detailsModal = host.querySelector('[aria-label="Return product details"]');
    assert.ok(detailsModal, 'Return product details modal should open on clicking row');
    const detailsBackdrop = host.querySelector('.sales-return-details-backdrop');
    assert.ok(detailsBackdrop, 'Return product details backdrop must exist');

    // Click "View Invoice" button inside the details modal
    const viewInvoiceBtn = [...detailsModal.querySelectorAll('button')].find(btn => btn.textContent.includes('View Invoice'));
    assert.ok(viewInvoiceBtn, 'View Invoice button must be present in return product details modal');
    await act(async () => viewInvoiceBtn.click());

    // InvoiceViewModal must be rendered
    const invoiceModal = document.querySelector('[aria-label="Invoice Details"]');
    assert.ok(invoiceModal, 'Invoice Details modal must open');
    const invoiceBackdrop = document.querySelector('.invoice-view-backdrop');
    assert.ok(invoiceBackdrop, 'Invoice view backdrop must exist');

    // Check that invoiceBackdrop has higher zIndex than return details
    const invoiceZIndex = Number(invoiceBackdrop.style.zIndex || 0);
    assert.ok(invoiceZIndex >= 1600, `Invoice view backdrop zIndex should be >= 1600, got ${invoiceZIndex}`);

    // Return product details modal should still exist underneath
    assert.ok(host.querySelector('[aria-label="Return product details"]'), 'Return details modal still mounted in background');

    // Close the invoice modal
    const closeInvoiceBtn = invoiceModal.querySelector('button[aria-label="Close invoice details"]');
    assert.ok(closeInvoiceBtn, 'Close button on invoice modal must exist');
    await act(async () => closeInvoiceBtn.click());

    // Invoice modal is closed
    assert.equal(document.querySelector('[aria-label="Invoice Details"]'), null);

    // Return product details modal is still open and ready
    assert.ok(host.querySelector('[aria-label="Return product details"]'), 'Return details modal remains open after closing invoice');

    // Now close return details modal
    const closeReturnBtn = host.querySelector('.sales-return-details-dialog button[aria-label="Close return product details"]');
    await act(async () => closeReturnBtn.click());
    assert.equal(host.querySelector('[aria-label="Return product details"]'), null, 'Return details modal is now closed');
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const name of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[name];
  }
});
