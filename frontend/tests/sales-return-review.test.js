import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('Sales Return Review button matches Warehouse Review theme, lists delivery drafts, and creates sales returns from popup', async () => {
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });

  try {
    const apis = await server.ssrLoadModule('/src/api/apiClient.js');
    for (const [name, api] of Object.entries(apis)) {
      if (name.endsWith('Api') && api && typeof api === 'object') {
        for (const key of Object.keys(api)) {
          if (typeof api[key] === 'function') api[key] = async () => ({ data: [] });
        }
      }
    }
    apis.setAccessToken(`test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.sig`);
    apis.authApi.getMe = async () => ({
      data: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: ['SALES_RETURN', 'SALES_VIEW'] },
    });

    let drafts = [
      {
        id: 11,
        deliveryId: 5,
        customerId: 2,
        invoiceId: 102,
        deliveryNumber: 'DEL-0005',
        invoiceNumber: 'INV-2026-000002',
        customerName: 'Apex Retail',
        customerAddress: '45 Main St',
        lineCount: 1,
        reviewDate: '2026-12-02',
      },
    ];
    let createdReturns = [];
    let submitPayload;

    apis.salesReturnApi.search = async () => ({ data: createdReturns });
    apis.salesReturnApi.deliveryDrafts = async () => ({ data: drafts });
    apis.salesReturnApi.getDeliveryDraft = async (deliveryId, customerId) => {
      assert.equal(deliveryId, 5);
      assert.equal(customerId, 2);
      return {
        data: {
          id: 11,
          deliveryId: 5,
          customerId: 2,
          invoiceId: 102,
          deliveryNumber: 'DEL-0005',
          invoiceNumber: 'INV-2026-000002',
          customerName: 'Apex Retail',
          recordVersion: 3,
          lines: [
            {
              invoiceItemId: 91,
              quantity: 2,
              conditionType: 'RESTOCKABLE',
              reason: 'Wrong item',
              productId: 19,
              productName: 'Widget',
              productSku: 'WID-01',
            },
          ],
        },
      };
    };
    apis.salesReturnApi.eligibleLines = async () => ({
      data: [
        {
          invoiceId: 102,
          invoiceItemId: 91,
          invoiceNumber: 'INV-2026-000002',
          invoiceDate: '2026-12-01',
          deliveryStatus: 'DELIVERED',
          productId: 19,
          productName: 'Widget',
          productSku: 'WID-01',
          availableQuantity: 4,
          soldQuantity: 4,
          unitPrice: 100,
          netUnitAmount: 100,
        },
        {
          invoiceId: 103,
          invoiceItemId: 92,
          invoiceNumber: 'INV-2026-000003',
          invoiceDate: '2026-12-01',
          deliveryStatus: 'OUT_FOR_DELIVERY',
          productId: 201,
          productName: 'Active Widget',
          productSku: 'ACT-1',
          productStatus: 'ACTIVE',
          availableQuantity: 3,
          soldQuantity: 3,
          unitPrice: 50,
          netUnitAmount: 50,
        },
        {
          invoiceId: 104,
          invoiceItemId: 93,
          invoiceNumber: 'INV-2026-000004',
          invoiceDate: '2026-12-01',
          deliveryStatus: 'PICKUP',
          productId: 202,
          productName: 'Inactive Widget',
          productSku: 'INA-2',
          productStatus: 'INACTIVE',
          availableQuantity: 2,
          soldQuantity: 2,
          unitPrice: 40,
          netUnitAmount: 40,
        },
        {
          invoiceId: 105,
          invoiceItemId: 94,
          invoiceNumber: 'INV-2026-000005',
          invoiceDate: '2026-12-01',
          deliveryStatus: 'DELIVERED',
          productId: 203,
          productName: 'Draft Widget',
          productSku: 'DRF-3',
          productStatus: 'DRAFT',
          availableQuantity: 2,
          soldQuantity: 2,
          unitPrice: 40,
          netUnitAmount: 40,
        },
        {
          invoiceId: 106,
          invoiceItemId: 95,
          invoiceNumber: 'INV-2026-000006',
          invoiceDate: '2026-12-01',
          deliveryStatus: 'PENDING',
          productId: 204,
          productName: 'Pending Only Widget',
          productSku: 'PND-4',
          productStatus: 'ACTIVE',
          availableQuantity: 2,
          soldQuantity: 2,
          unitPrice: 40,
          netUnitAmount: 40,
        },
      ],
    });
    apis.salesReturnApi.getReasons = async () => ({ data: [{ id: 1, name: 'Wrong item' }] });
    apis.salesReturnApi.createDeliveryReturn = async (deliveryId, customerId, payload, key) => {
      assert.equal(deliveryId, 5);
      assert.equal(customerId, 2);
      assert.ok(key);
      submitPayload = payload;
      drafts = [];
      createdReturns = [
        {
          id: 77,
          returnNumber: 'SR-2026-0077',
          customerId: 2,
          customerName: 'Apex Retail',
          invoiceNumber: 'INV-2026-000002',
          deliveryNumber: 'DEL-0005',
          returnDate: '2026-12-02',
          status: 'GOOD_RETURN',
          totalAmount: 200,
          items: [{ id: 1, productId: 19, productName: 'Widget', conditionType: 'RESTOCKABLE', quantity: 2, totalAmount: 200 }],
        },
      ];
      return { data: createdReturns };
    };

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: SalesReturnsPage } = await server.ssrLoadModule('/src/views/SalesReturnsPage.jsx');

    await act(async () => {
      root.render(React.createElement(AuthProvider, null, React.createElement(ToastProvider, null, React.createElement(SalesReturnsPage))));
    });
    await act(async () => new Promise(resolve => setTimeout(resolve, 60)));

    const button = (text, scope = host) => [...scope.querySelectorAll('button')].find(btn => btn.textContent.includes(text));
    const reviewBtn = button('Sales Return Review');
    assert.ok(reviewBtn, 'Sales Return Review button renders beside New Sales Return');
    assert.ok(reviewBtn.classList.contains('onhold-warehouse-review-button'), 'Uses the Warehouse Review button theme');
    assert.ok(reviewBtn.textContent.includes('(1)'), 'Shows pending review count');

    await act(async () => reviewBtn.click());
    await act(async () => new Promise(resolve => setTimeout(resolve, 40)));

    const queue = host.querySelector('.sales-return-review-queue');
    assert.ok(queue, 'Sales Return Review queue renders');
    const headers = [...queue.querySelectorAll('table th')].map(th => th.textContent.trim());
    assert.ok(headers.includes('Delivery number'));
    assert.ok(headers.includes('Invoice number'));
    assert.ok(headers.includes('Customer name'));
    assert.ok(headers.includes('Date'));

    const row = queue.querySelector('tbody tr');
    assert.match(row.textContent, /DEL-0005.*INV-2026-000002.*Apex Retail.*2026-12-02/);

    await act(async () => row.click());
    await act(async () => new Promise(resolve => setTimeout(resolve, 60)));

    const reviewModal = host.querySelector('dialog.sales-return-review-dialog[open]');
    assert.ok(reviewModal, 'Clicking the row opens the Sales Return review popup');
    assert.match(reviewModal.textContent, /Review Sales Return: DEL-0005/);
    assert.match(reviewModal.textContent, /Widget/);
    assert.equal(submitPayload, undefined);

    const searchBox = reviewModal.querySelector('[aria-label="Search returned product"]');
    await act(async () => searchBox.focus());
    await act(async () => new Promise(resolve => setTimeout(resolve, 60)));
    const listboxText = reviewModal.querySelector('#return-product-results')?.textContent || '';
    assert.match(listboxText, /Active Widget/);
    assert.match(listboxText, /Inactive Widget/);
    assert.doesNotMatch(listboxText, /Draft Widget/);
    assert.doesNotMatch(listboxText, /Pending Only Widget/);

    await act(async () => button('Create Sales Return', reviewModal).click());
    await act(async () => new Promise(resolve => setTimeout(resolve, 60)));

    assert.equal(submitPayload.expectedVersion, 3);
    assert.equal(submitPayload.lines[0].invoiceItemId, 91);
    assert.equal(submitPayload.lines[0].quantity, 2);
    assert.equal(host.querySelector('dialog.sales-return-review-dialog[open]'), null, 'Creating sales return closes the review popup');
    assert.match(queue.textContent, /No Sales Returns Awaiting Review/, 'Processed return leaves the review queue');
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});
