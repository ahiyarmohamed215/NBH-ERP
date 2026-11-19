import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('delivery pickup page has invoice search bar with dropdown, add to table button, invoice popup view on click, and reduced remarks height', async () => {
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

    apis.setAccessToken(`test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.sig`);
    const user = { username: 'pickup-tester', roles: [], permissions: ['DELIVERY_VIEW', 'DELIVERY_MANAGE'] };
    apis.authApi.getMe = async () => ({ data: user });
    apis.default.get = async () => ({ data: [] });

    const invoice1 = {
      id: 101,
      publicId: 'inv-101',
      invoiceNumber: 'INV-2026-000101',
      customerId: 5,
      customerName: 'Global Traders PLC',
      customerCode: 'CUST-005',
      customerAddress: '42 Harbor Road, Colombo',
      address: '42 Harbor Road, Colombo',
      netTotal: 15400,
      subtotal: 16000,
      discountAmount: 600,
      status: 'POSTED',
      invoiceDate: '2026-11-04',
      createdAt: '2026-11-04T10:30:00Z',
      items: [
        {
          id: 1,
          productSku: 'PROD-A',
          productName: 'Heavy Duty Widget',
          quantity: 2,
          unitPrice: 8000,
          totalPrice: 16000,
        },
      ],
    };

    const invoice2 = {
      id: 102,
      publicId: 'inv-102',
      invoiceNumber: 'INV-2026-000102',
      customerId: 8,
      customerName: 'Southern Retailers',
      customerCode: 'CUST-008',
      customerAddress: '15 Main St, Galle',
      address: '15 Main St, Galle',
      netTotal: 8200,
      subtotal: 8200,
      discountAmount: 0,
      status: 'POSTED',
      invoiceDate: '2026-11-04',
      createdAt: '2026-11-04T11:00:00Z',
      items: [
        {
          id: 2,
          productSku: 'PROD-B',
          productName: 'Standard Cable',
          quantity: 10,
          unitPrice: 820,
          totalPrice: 8200,
        },
      ],
    };

    apis.deliveryApi.getPendingInvoices = async () => ({ data: [invoice1, invoice2] });
    apis.deliveryApi.search = async () => ({ data: [] });
    apis.salesApi.getById = async (id) => {
      if (String(id) === '101' || id === 'inv-101') return { data: invoice1 };
      if (String(id) === '102' || id === 'inv-102') return { data: invoice2 };
      return { data: invoice1 };
    };

    const { default: DeliveryHub } = await server.ssrLoadModule('/src/views/DeliveryHub.jsx');
    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');

    const render = () => root.render(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ToastProvider,
          null,
          React.createElement(DeliveryHub, { activeSubTab: 'deliveries' })
        )
      )
    );

    await act(async () => render());

    const findButton = (text) => [...host.querySelectorAll('button')].find(b => b.textContent.trim().includes(text));

    // Open Pickup
    const pickupBtn = findButton('Pickup');
    assert.ok(pickupBtn, 'Pickup button should exist in header');
    await act(async () => pickupBtn.click());

    // 1. Verify remarks textarea height (increased by 1cm to calc(1.5in - 1.5cm))
    const remarksTextarea = host.querySelector('textarea[aria-label="Pickup remarks / notes"]');
    assert.ok(remarksTextarea, 'Remarks / notes textarea should exist');
    assert.match(
      remarksTextarea.getAttribute('style') || '',
      /calc\(1\.5in - 1\.5cm\)/,
      'Remarks textarea style must specify calc(1.5in - 1.5cm)'
    );

    // 2. Verify Search Bar and Dropdown
    const searchInput = host.querySelector('input[aria-label="Search invoice for pickup"]');
    assert.ok(searchInput, 'Invoice search bar for pickup should exist');

    const addToTableBtn = host.querySelector('button[aria-label="Add to table"]');
    assert.ok(addToTableBtn, 'Add to Table button should exist next to the search/dropdown');

    await act(async()=>searchInput.focus());
    // Candidate invoices appear in the dropdown list
    assert.ok(host.textContent.includes('INV-2026-000101'), 'Dropdown should list pending invoices');
    assert.ok(host.textContent.includes('INV-2026-000102'), 'Dropdown should list second pending invoice');

    // 3. Search and Add an invoice using the Search Bar and "Add to Table" button
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(searchInput, '101');
      searchInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });

    await act(async () => {
      addToTableBtn.click();
    });

    // Verify invoice 101 is now in the table
    const table = host.querySelector('.delivery-items table');
    assert.ok(table, 'Pickup invoices table should exist');
    assert.ok(table.textContent.includes('INV-2026-000101'), 'Invoice 101 must be added to the table');
    assert.ok(table.textContent.includes('Global Traders PLC'), 'Customer name must be in the table');

    // 4. Click that table invoice to open the Invoice Page Popup View
    const invoiceLink = [...table.querySelectorAll('button')].find(b => b.textContent.includes('INV-2026-000101'));
    assert.ok(invoiceLink, 'Clickable invoice link should exist in the table');

    await act(async () => {
      invoiceLink.click();
    });

    // Verify the exact invoice page popup view opened
    const popupModal = host.querySelector('.invoice-details-popup');
    assert.ok(popupModal, 'Invoice details popup modal (.invoice-details-popup) must appear');
    assert.ok(popupModal.textContent.includes('NBH ENTERPRISE'), 'Must have NBH ENTERPRISE letterhead');
    assert.ok(popupModal.textContent.includes('Sales Invoice'), 'Must have Sales Invoice eyebrow');
    assert.ok(popupModal.textContent.includes('INV-2026-000101'), 'Must display invoice number');
    assert.ok(popupModal.textContent.includes('Global Traders PLC'), 'Must display customer name');
    assert.ok(popupModal.textContent.includes('Heavy Duty Widget'), 'Must display line item product');
    assert.ok(popupModal.textContent.includes('15,400.00'), 'Must display net total');

    // Verify Print button is available in the popup
    const printBtn = popupModal.querySelector('.purchase-inspection-table-print');
    assert.ok(printBtn, 'Print button must exist in popup view');

    // Close the popup view
    const closeBtn = popupModal.querySelector('button[aria-label="Close invoice details"]');
    assert.ok(closeBtn, 'Close button must exist in popup view');
    await act(async () => {
      closeBtn.click();
    });
    assert.equal(host.querySelector('.invoice-details-popup'), null, 'Modal should close when close button is clicked');

    // 5. Test removing invoice from the table
    const removeBtn = table.querySelector('button[aria-label="Remove invoice INV-2026-000101 from pickup"]');
    assert.ok(removeBtn, 'Remove button should exist on the table row');
    await act(async () => {
      removeBtn.click();
    });

    assert.ok(document.querySelector('[role="alertdialog"]'));
    await act(async()=>document.querySelector('.purchase-remove-confirm').click());
    assert.ok(
      table.textContent.includes('No invoices added'),
      'Table should show empty message after removing the invoice'
    );
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) {
      delete globalThis[key];
    }
  }
});
