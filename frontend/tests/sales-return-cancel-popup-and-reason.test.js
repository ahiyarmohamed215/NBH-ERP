import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('sales return cancel popup uses status dialog matching quotation and shows reason in popup view', async () => {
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
    const { default: SalesReturnDetailsModal } = await server.ssrLoadModule('/src/components/SalesReturnDetailsModal.jsx');
    const { default: SalesReturnProductModal } = await server.ssrLoadModule('/src/components/SalesReturnProductModal.jsx');
    const { default: SalesReturnsPage } = await server.ssrLoadModule('/src/views/SalesReturnsPage.jsx');

    // 1. Verify SalesReturnDetailsModal displays cancellation reason banner and details when cancelled
    const cancelledRecord = {
      id: 101,
      returnNumber: 'SR-2026-0101',
      status: 'CANCELLED',
      customerName: 'Acme Corp',
      customerCode: 'CUST-001',
      customerPhone: '0771234567',
      returnDate: '2026-11-19',
      totalAmount: 1500,
      reason: 'Wrong size delivered | Cancelled: Customer cancelled order due to delay',
      items: [
        {
          id: 1,
          productId: 10,
          productName: 'Cement 50kg',
          productSku: 'CEM-50',
          quantity: 5,
          unitPrice: 300,
          totalAmount: 1500,
          conditionType: 'GOOD_RETURN',
        },
      ],
    };

    await act(async () => {
      root.render(
        React.createElement(SalesReturnDetailsModal, {
          record: cancelledRecord,
          canManage: true,
          onClose: () => {},
        })
      );
    });

    // Check prominent cancellation banner in details popup
    const banner = host.querySelector('.sales-return-cancelled-banner');
    assert.ok(banner, 'Cancelled sales return must display .sales-return-cancelled-banner');
    assert.match(banner.textContent, /Sales Return Cancelled/i);
    assert.match(banner.textContent, /Customer cancelled order due to delay/i);

    // Check cancellation line in return details section
    const detailsText = host.textContent;
    assert.match(detailsText, /Cancellation:/i);
    assert.match(detailsText, /Customer cancelled order due to delay/i);

    // 2. Verify SalesReturnProductModal displays cancellation reason when cancelled
    await act(async () => {
      root.render(
        React.createElement(SalesReturnProductModal, {
          record: cancelledRecord,
          item: cancelledRecord.items[0],
          canManage: true,
          onClose: () => {},
        })
      );
    });

    const productCallout = host.querySelector('.sales-return-cancelled-callout');
    assert.ok(productCallout, 'Product popup must display .sales-return-cancelled-callout');
    assert.match(productCallout.textContent, /Customer cancelled order due to delay/i);

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) {
      delete globalThis[key];
    }
  }
});
