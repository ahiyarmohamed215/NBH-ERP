import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

function setInputValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
}

async function flush(ticks = 6) {
  for (let i = 0; i < ticks; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
  }
}

test('Outstanding Balance and Advance Balance hide carried/used rows, omit added-to-invoice filters, and update top-right total balance card on customer search', async () => {
  const win = new Window({ url: 'http://localhost/payments/outstanding' });
  Object.assign(globalThis, {
    window: win,
    document: win.document,
    localStorage: win.localStorage,
    HTMLElement: win.HTMLElement,
    Event: win.Event,
    CustomEvent: win.CustomEvent,
    MouseEvent: win.MouseEvent,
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
    localStorage.setItem(
      'nbh_token',
      `test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.sig`
    );
    apis.authApi.getMe = async () => ({
      data: { username: 'admin', fullName: 'Admin', roles: ['ROLE_ADMIN'], permissions: [] },
    });
    apis.customerApi.getAll = async () => ({ data: [] });
    apis.paymentApi.search = async (params = {}) => {
      if (params.paymentType === 'ADVANCE') {
        return {
          data: {
            content: [
              {
                id: 1,
                paymentNumber: 'ADV-001',
                customerId: 10,
                customerName: 'Alpha Hardware',
                paymentDate: '2026-12-10',
                amount: 5000,
                availableAmount: 5000,
                paymentMethod: 'Cash',
                status: 'COMPLETED',
                carriedToInvoiceId: null,
                carriedToInvoiceNumber: null,
              },
              {
                id: 2,
                paymentNumber: 'ADV-002',
                customerId: 11,
                customerName: 'Beta Traders',
                paymentDate: '2026-12-10',
                amount: 2500,
                availableAmount: 2500,
                paymentMethod: 'Bank Transfer',
                status: 'COMPLETED',
                carriedToInvoiceId: null,
                carriedToInvoiceNumber: null,
              },
              {
                id: 3,
                paymentNumber: 'ADV-003',
                customerId: 10,
                customerName: 'Alpha Hardware',
                paymentDate: '2026-12-09',
                amount: 4000,
                availableAmount: 4000,
                paymentMethod: 'Cash',
                status: 'COMPLETED',
                carriedToInvoiceId: 99,
                carriedToInvoiceNumber: 'INV-2026-0099',
              },
              {
                id: 4,
                paymentNumber: 'ADV-004',
                customerId: 10,
                customerName: 'Alpha Hardware',
                paymentDate: '2026-12-08',
                amount: 3000,
                availableAmount: 0,
                paymentMethod: 'Cash',
                status: 'COMPLETED',
              },
              {
                id: 5,
                paymentNumber: 'ADV-005',
                customerId: 11,
                customerName: 'Beta Traders',
                paymentDate: '2026-12-08',
                amount: 1000,
                availableAmount: 1000,
                paymentMethod: 'Cash',
                status: 'VOIDED',
              },
            ],
          },
        };
      }
      return { data: { content: [] } };
    };
    apis.salesApi.search = async () => ({
      data: {
        content: [
          {
            id: 101,
            invoiceNumber: 'INV-2026-0101',
            customerId: 10,
            customerName: 'Alpha Hardware',
            deliveryStatus: 'DELIVERED',
            invoiceDate: '2026-12-10',
            netTotal: 12000,
            paidAmount: 2000,
            balanceAmount: 10000,
            status: 'PARTIAL',
            carriedToInvoiceId: null,
            carriedToInvoiceNumber: null,
          },
          {
            id: 102,
            invoiceNumber: 'INV-2026-0102',
            customerId: 11,
            customerName: 'Beta Traders',
            deliveryStatus: 'DELIVERED',
            invoiceDate: '2026-12-10',
            netTotal: 5000,
            paidAmount: 0,
            balanceAmount: 5000,
            status: 'COMPLETED',
            carriedToInvoiceId: null,
            carriedToInvoiceNumber: null,
          },
          {
            id: 103,
            invoiceNumber: 'INV-2026-0103',
            customerId: 10,
            customerName: 'Alpha Hardware',
            deliveryStatus: 'DELIVERED',
            invoiceDate: '2026-12-09',
            netTotal: 8000,
            paidAmount: 0,
            balanceAmount: 8000,
            status: 'COMPLETED',
            carriedToInvoiceId: 200,
            carriedToInvoiceNumber: 'INV-2026-0200',
          },
        ],
      },
    });

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: PaymentsHub } = await server.ssrLoadModule('/src/views/PaymentsHub.jsx');

    await act(async () => {
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            ToastProvider,
            null,
            React.createElement(PaymentsHub, { activeSubTab: 'outstanding-payments' })
          )
        )
      );
    });
    await flush();

    // 1. Tab labels renamed to Outstanding Balance & Advance Balance.
    const tabLabels = [...host.querySelectorAll('.erp-tab')].map((b) => b.textContent.trim());
    assert.ok(tabLabels.includes('Outstanding Balance'), 'Expected Outstanding Balance tab label');
    assert.ok(tabLabels.includes('Advance Balance'), 'Expected Advance Balance tab label');
    assert.ok(!tabLabels.includes('Outstanding Payments'), 'Old Outstanding Payments label should be renamed');
    assert.ok(!tabLabels.includes('Advance Payments'), 'Old Advance Payments label should be renamed');

    // 2. Outstanding Balance hides INV-2026-0103 (carried/added to invoice), omits Added/Not Added filter, and shows top-right total card.
    assert.equal(host.querySelector('[aria-label="Outstanding status filter"]'), null);
    const outTableText = host.querySelector('table')?.textContent || '';
    assert.match(outTableText, /INV-2026-0101/);
    assert.match(outTableText, /INV-2026-0102/);
    assert.doesNotMatch(outTableText, /INV-2026-0103/);

    const outCard = host.querySelector('[aria-label="Total outstanding balance"]');
    assert.ok(outCard, 'Top-right Total Outstanding Balance card must render');
    assert.match(outCard.textContent, /15,000\.00/);

    // Searching a customer updates the top-right outstanding balance card to that customer's total.
    const outSearch = host.querySelector('input[aria-label="Search outstanding balance"]');
    await act(async () => {
      setInputValue(outSearch, 'Alpha Hardware');
    });
    await flush(3);
    assert.match(outCard.textContent, /10,000\.00/);
    assert.doesNotMatch(host.querySelector('table')?.textContent || '', /INV-2026-0102/);

    // 3. Switch to Advance Balance tab: hides carried (ADV-003), used (ADV-004), and voided (ADV-005) advances.
    const advTabBtn = [...host.querySelectorAll('.erp-tab')].find((b) => b.textContent.trim() === 'Advance Balance');
    await act(async () => {
      advTabBtn.click();
    });
    await flush();

    assert.equal(host.querySelector('[aria-label="Advance status filter"]'), null);
    const advRows = host.querySelectorAll('tbody tr');
    assert.equal(advRows.length, 2, 'Only active unattached advances with positive credit should appear');
    const advCard = host.querySelector('[aria-label="Total advance balance"]');
    assert.ok(advCard, 'Top-right Total Advance Balance card must render');
    assert.match(advCard.textContent, /7,500\.00/);

    // Searching Alpha Hardware updates the top-right advance balance card to 5,000.00; non-matching customer shows 0.00.
    const advSearch = host.querySelector('input[aria-label="Search advance balance"]');
    await act(async () => {
      setInputValue(advSearch, 'Alpha Hardware');
    });
    await flush(3);
    assert.match(advCard.textContent, /5,000\.00/);

    await act(async () => {
      setInputValue(advSearch, 'Gamma Corp');
    });
    await flush(3);
    assert.match(advCard.textContent, /0\.00/);
  } finally {
    await act(async () => {
      root.unmount();
    });
    await server.close();
    await win.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'HTMLElement', 'Event', 'CustomEvent', 'MouseEvent', 'IS_REACT_ACT_ENVIRONMENT']) {
      delete globalThis[key];
    }
  }
});
