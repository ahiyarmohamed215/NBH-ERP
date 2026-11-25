import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('popup view displays status change reason for products, warehouses, brands, and categories', async () => {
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
    for (const [key, api] of Object.entries(apis)) {
      if (key.endsWith('Api') && api && typeof api === 'object') {
        for (const method of Object.keys(api)) {
          if (typeof api[method] === 'function') api[method] = async () => ({ data: [] });
        }
      }
    }

    localStorage.setItem(
      'nbh_token',
      `test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.sig`
    );
    apis.authApi.getMe = async () => ({ data: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: [] } });

    const mastersData = {
      products: [
        { id: 1, sku: 'PROD-01', name: 'Test Product', status: 'ACTIVE', isActive: true, statusReason: 'Initially approved product' },
      ],
      warehouses: [
        { id: 1, code: 'WH-01', name: 'Central Warehouse', status: 'ACTIVE', isActive: true, statusReason: 'Facility operational' },
      ],
      brands: [
        { id: 1, code: 'BR-01', name: 'Apex Brand', status: 'ACTIVE', isActive: true, statusReason: 'Brand certified' },
      ],
      categories: [
        { id: 1, code: 'CAT-01', name: 'Building Materials', status: 'ACTIVE', isActive: true, statusReason: 'Category verified' },
      ],
    };

    const statusChanges = [];
    for (const [type, apiKey] of Object.entries({
      products: 'productApi',
      warehouses: 'warehouseApi',
      brands: 'brandApi',
      categories: 'categoryApi',
    })) {
      const api = apis[apiKey];
      api[type === 'products' ? 'getProducts' : 'getAll'] = async () => ({
        data: type === 'products' ? { content: mastersData[type] } : mastersData[type],
      });
      api.changeStatus = async (id, status, reason) => {
        statusChanges.push({ type, id, status, reason });
        const row = mastersData[type].find((item) => item.id === id);
        Object.assign(row, { status, statusReason: reason, isActive: status === 'ACTIVE' });
        return { data: { success: true, data: row } };
      };
    }

    const { default: MastersView } = await server.ssrLoadModule('/src/views/MastersView.jsx');
    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');

    const click = async (el) => {
      assert.ok(el, 'Target element exists to click');
      await act(async () => el.click());
    };

    const enter = async (input, value) =>
      act(async () => {
        Object.getOwnPropertyDescriptor(
          input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype,
          'value'
        ).set.call(input, value);
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
      });

    for (const [type, kindName] of Object.entries({
      products: 'Product',
      warehouses: 'Warehouse',
      brands: 'Brand',
      categories: 'Category',
    })) {
      await act(async () =>
        root.render(
          React.createElement(
            AuthProvider,
            null,
            React.createElement(
              ToastProvider,
              null,
              React.createElement(MastersView, { key: type, activeSubTab: type, isStandalone: true })
            )
          )
        )
      );

      // 1. Click row to open view popup
      const row = [...host.querySelectorAll('tbody tr')].find((tr) =>
        tr.textContent.includes(mastersData[type][0].name)
      );
      assert.ok(row, `${kindName} row found in table`);
      await click(row);

      // Verify popup opened and shows the initial Status change reason
      const dialog = host.querySelector('[role="dialog"]');
      assert.ok(dialog, `${kindName} details popup dialog is open`);

      const getDetailsItem = (label) =>
        [...dialog.querySelectorAll('.master-details-grid > div')].find(
          (div) => div.querySelector('dt')?.textContent.trim() === label
        );

      let reasonItem = getDetailsItem('Status change reason');
      assert.ok(reasonItem, `${kindName} popup displays 'Status change reason' field`);
      assert.equal(
        reasonItem.querySelector('dd')?.textContent.trim(),
        mastersData[type][0].statusReason,
        `${kindName} popup shows existing status reason`
      );

      // 2. Click Deactivate button inside the popup
      const deactivateBtn = [...dialog.querySelectorAll('button')].find(
        (b) =>
          b.getAttribute('aria-label') === `Deactivate ${kindName}` ||
          b.textContent.trim().includes(`Deactivate ${kindName}`)
      );
      assert.ok(deactivateBtn, `Deactivate button found for ${kindName}`);
      await click(deactivateBtn);

      // 3. Status change dialog opens requiring a reason
      const statusDialog = host.querySelector('[aria-label="Change ' + kindName + ' status"]');
      assert.ok(statusDialog, `Status change confirmation dialog opened for ${kindName}`);
      const confirmBtn = statusDialog.querySelector('[aria-label="Confirm status change"]');
      assert.equal(confirmBtn.disabled, true, 'Confirm button is disabled without a reason');

      const reasonText = `${kindName} paused for quality audit`;
      await enter(statusDialog.querySelector('textarea'), reasonText);
      assert.equal(confirmBtn.disabled, false, 'Confirm button enabled with reason');
      await click(confirmBtn);

      // 4. Verify status change was recorded and popup view immediately shows updated status reason
      assert.equal(statusChanges.at(-1).reason, reasonText);
      assert.equal(statusChanges.at(-1).status, 'INACTIVE');

      reasonItem = getDetailsItem('Status change reason');
      assert.ok(reasonItem, `${kindName} popup retains 'Status change reason' field`);
      assert.equal(
        reasonItem.querySelector('dd')?.textContent.trim(),
        reasonText,
        `${kindName} popup updates to show new status reason immediately upon status change`
      );

      // Close modal
      const closeBtn = [...dialog.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Close');
      if (closeBtn) await click(closeBtn);
    }
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
  }
});
