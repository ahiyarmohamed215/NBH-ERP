import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('quotation workstation footer net total font size is compact and create button remains visible', async () => {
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
            React.createElement(QuotationView, {})
          )
        )
      )
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve, 80)));

    // Open workstation
    const newQuotationBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('New Quotation'));
    assert.ok(newQuotationBtn, 'New Quotation button must be present');
    await act(async () => newQuotationBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    const workstation = host.querySelector('.quotation-page');
    assert.ok(workstation, 'Workstation must be open');

    const actionsBar = workstation.querySelector('.quotation-form-actions');
    assert.ok(actionsBar, 'Workstation actions bar must be present');

    // Verify Net Total font size is NOT 1.25rem (should be var(--erp-text-body))
    const strongs = [...actionsBar.querySelectorAll('strong')];
    const discountElem = strongs[0];
    const netTotalElem = strongs[1];
    assert.ok(discountElem, 'Discount amount strong element must be present');
    assert.equal(discountElem.style.fontSize, 'var(--erp-text-caption)', 'Discount amount should be var(--erp-text-caption)');
    assert.ok(netTotalElem, 'Net Total amount strong element must be present');
    assert.notEqual(netTotalElem.style.fontSize, '1.25rem', 'Net Total amount should not be 1.25rem');
    assert.equal(netTotalElem.style.fontSize, 'var(--erp-text-body)', 'Net Total amount should be var(--erp-text-body)');

    // Verify Create Quotation button exists in the actions bar
    const createBtn = [...actionsBar.querySelectorAll('button')].find((b) => b.textContent.includes('Create Quotation'));
    assert.ok(createBtn, 'Create Quotation button must be in actions bar');

  } finally {
    await act(async () => root.unmount());
    await server.close();
  }
});
