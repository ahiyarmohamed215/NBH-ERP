import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('POS rejects add-to-table on live stock conflict, updates Qty readout inline, and lets rep add remaining stock', async () => {
  const window = new Window({ url: 'http://localhost/' });
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
    sessionStorage: window.sessionStorage,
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

    apis.setAccessToken(
      `test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.sig`
    );
    apis.authApi.getMe = async () => ({
      data: { id: 2, username: 'rep2', roles: ['ROLE_CASHIER'], permissions: ['SALES_CREATE'] },
    });
    apis.warehouseApi.getActive = async () => ({
      data: [{ id: 1, code: 'WH-1', name: 'Main Warehouse' }],
    });
    apis.productApi.searchActive = async () => ({
      data: [{ id: 1, name: 'Cement 50kg', sku: 'CEM-50', sellingPrice: 2500, warehouseId: 1 }],
    });

    // Initially 100 are available on Rep 2's screen; Rep 1 grabs 50 right before Rep 2 clicks Add Product.
    let serverAvailable = 100;
    const syncCalls = [];
    const releasedSessions = [];

    apis.inventoryApi.getBalances = async () => ({
      data: {
        content: [
          {
            productId: 1,
            warehouseId: 1,
            quantity: 100,
            reservedQuantity: 100 - serverAvailable,
            availableQuantity: serverAvailable,
          },
        ],
      },
    });
    apis.salesApi.syncCartReservations = async (sessionId, items) => {
      syncCalls.push({ sessionId, items });
      const requested = Number(items[0]?.quantity || 0);
      if (syncCalls.length === 1) {
        serverAvailable = 50;
        const err = new Error("Only 50 units of 'Cement 50kg' available in Main Warehouse.");
        err.response = {
          status: 422,
          data: {
            code: 'INSUFFICIENT_STOCK',
            message: "Only 50 units of 'Cement 50kg' available in Main Warehouse.",
          },
        };
        throw err;
      }
      serverAvailable = 50 - requested;
      return {
        data: {
          sessionId,
          items,
          balances: [
            {
              warehouseId: 1,
              productId: 1,
              quantity: 100,
              reservedQuantity: 100 - serverAvailable,
              availableQuantity: serverAvailable,
            },
          ],
          expiresAt: new Date(Date.now() + 300_000).toISOString(),
        },
      };
    };
    apis.salesApi.releaseCartReservations = async (sessionId) => {
      releasedSessions.push(sessionId);
      serverAvailable = 50;
      return {
        data: {
          sessionId,
          items: [],
          balances: [
            {
              warehouseId: 1,
              productId: 1,
              quantity: 100,
              reservedQuantity: 50,
              availableQuantity: 50,
            },
          ],
          expiresAt: null,
        },
      };
    };

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: PosView } = await server.ssrLoadModule('/src/views/PosView.jsx');

    await act(async () => {
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(ToastProvider, null, React.createElement(PosView, { onExitPos: () => {} }))
        )
      );
    });
    await act(async () => new Promise((r) => setTimeout(r, 100)));

    const productRow = () => host.querySelector('[aria-label="Select Cement 50kg"]');
    assert.match(productRow().textContent, /In Stock \(100\)/);

    await act(async () => productRow().click());
    const qtyInput = () => host.querySelector('.pos-staging-fields input[type="number"][min="1"]');
    const setQty = async (value) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(qtyInput(), value);
        qtyInput().dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    const addButton = () => [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Add Product');

    // Rep 2 enters 100 and clicks Add Product simultaneously with Rep 1 reserving 50.
    await setQty('100');
    await act(async () => addButton().click());

    assert.equal(host.querySelectorAll('.pos-cart-table tbody .pos-cart-details-row').length, 0, 'Rejected add must not enter cart');
    const inlineAlert = host.querySelector('.pos-staging-stock-error[role="alert"]');
    assert.ok(inlineAlert, 'Inline stock error should appear inside the staging panel');
    assert.match(inlineAlert.textContent, /Only 50 units of 'Cement 50kg' available in Main Warehouse\./);
    assert.match(host.querySelector('.pos-staging-fields label[title^="Available:"]').textContent, /Qty \(50\)/);
    assert.match(productRow().textContent, /In Stock \(50\)/);
    assert.equal(addButton().disabled, true, 'Add button stays disabled while entered qty (100) exceeds refreshed stock (50)');

    // Rep 2 lowers qty to 50 -> error clears and Add Product reserves the remaining 50.
    await setQty('50');
    assert.equal(host.querySelector('.pos-staging-stock-error'), null, 'Editing qty clears the inline stock error');
    assert.equal(addButton().disabled, false);

    await act(async () => addButton().click());
    assert.equal(syncCalls.length, 2);
    assert.equal(syncCalls[0].sessionId, syncCalls[1].sessionId);
    assert.equal(host.querySelectorAll('.pos-cart-table tbody .pos-cart-details-row').length, 1);
    assert.match(productRow().textContent, /Out of Stock \(0\)/);

    // Clearing the bill releases the session reservation on the backend.
    await act(async () => host.querySelector('[title="Clear current bill"]').click());
    await act(async () => document.querySelector('.purchase-remove-confirm').click());
    assert.deepEqual(releasedSessions, [syncCalls[0].sessionId]);
    assert.match(productRow().textContent, /In Stock \(50\)/);
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'sessionStorage', 'IS_REACT_ACT_ENVIRONMENT']) {
      delete globalThis[key];
    }
  }
});
