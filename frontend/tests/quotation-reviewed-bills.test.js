import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

const REVIEWED_BILLS = [
  {
    id: 101,
    heldNumber: 'HLD-2026-000101',
    status: 'STOCK_ADJUSTED',
    customerId: 11,
    customerCode: 'CUST-A',
    customerName: 'Alpha Hardware',
    customerAddress: '12 Galle Road, Colombo',
    customerPhone: '0771112222',
    createdByName: 'Nimal',
    invoiceDate: '2026-12-10',
    reviewedAt: '2026-12-10T10:15:00',
    subtotal: 2500,
    discountAmount: 0,
    taxAmount: 0,
    netTotal: 2500,
    items: [
      {
        id: 1,
        productId: 501,
        productSku: 'SKU-ROD',
        productName: 'Steel Rod 10mm',
        warehouseId: 1,
        warehouseName: 'Main Warehouse',
        quantity: 2.5,
        unitPrice: 1000,
        discountAmount: 0,
        totalPrice: 2500,
      },
    ],
  },
  {
    id: 102,
    heldNumber: 'HLD-2026-000102',
    status: 'STOCK_ADJUSTED',
    customerId: 11,
    customerCode: 'CUST-A',
    customerName: 'Alpha Hardware',
    customerAddress: '12 Galle Road, Colombo',
    customerPhone: '0771112222',
    createdByName: 'Kamal',
    invoiceDate: '2026-12-11',
    reviewedAt: '2026-12-11T09:00:00',
    subtotal: 1500,
    discountAmount: 0,
    taxAmount: 0,
    netTotal: 1500,
    items: [
      {
        id: 2,
        productId: 502,
        productSku: 'SKU-PVC',
        productName: 'PVC Pipe 2in',
        warehouseId: 1,
        warehouseName: 'Main Warehouse',
        quantity: 2.5,
        unitPrice: 600,
        discountAmount: 0,
        totalPrice: 1500,
      },
    ],
  },
  {
    id: 103,
    heldNumber: 'HLD-2026-000103',
    status: 'STOCK_ADJUSTED',
    customerId: 22,
    customerCode: 'CUST-B',
    customerName: 'Beta Traders',
    customerAddress: '45 Kandy Road, Kelaniya',
    customerPhone: '0773334444',
    createdByName: 'Sunil',
    invoiceDate: '2026-12-11',
    reviewedAt: '2026-12-11T11:30:00',
    subtotal: 6000,
    discountAmount: 0,
    taxAmount: 0,
    netTotal: 6000,
    items: [
      {
        id: 3,
        productId: 503,
        productSku: 'SKU-CEM',
        productName: 'Cement 50kg',
        warehouseId: 2,
        warehouseName: 'Yard Store',
        quantity: 3,
        unitPrice: 2000,
        discountAmount: 0,
        totalPrice: 6000,
      },
    ],
  },
];

const REVIEWED_CUSTOMERS = [
  { id: 11, code: 'CUST-A', name: 'Alpha Hardware', address: '12 Galle Road, Colombo', phone: '0771112222', billCount: 2, totalAmount: 4000 },
  { id: 22, code: 'CUST-B', name: 'Beta Traders', address: '45 Kandy Road, Kelaniya', phone: '0773334444', billCount: 1, totalAmount: 6000 },
];

const setInputValue = (input, value) => {
  const proto = input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  input.dispatchEvent(new window.Event('change', { bubbles: true }));
};

const flush = async (ticks = 6) => {
  for (let i = 0; i < ticks; i += 1) {
    await act(async () => {
      await Promise.resolve();
      await new Promise((r) => setTimeout(r, 15));
    });
  }
};

test('QuotationView shows only created quotations (empty when none exist), opens Create Invoice-styled New Quotation with reviewed bills only, saves quotation, downloads PDF, and filters totals', async () => {
  const win = new Window({ url: 'http://localhost/' });
  Object.assign(globalThis, {
    window: win,
    document: win.document,
    localStorage: win.localStorage,
    sessionStorage: win.sessionStorage,
    HTMLElement: win.HTMLElement,
    Node: win.Node,
    Event: win.Event,
    MouseEvent: win.MouseEvent,
    KeyboardEvent: win.KeyboardEvent,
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
      data: {
        id: 1,
        username: 'admin',
        roles: ['ROLE_ADMIN'],
        permissions: ['QUOTATION_VIEW', 'QUOTATION_MANAGE', 'SALES_CREATE', 'SALES_EDIT'],
      },
    });

    const savedQuotations = [];
    const createPayloads = [];
    const updatePayloads = [];
    const pdfDownloads = [];

    apis.quotationApi.search = async () => ({
      data: { content: [...savedQuotations], totalElements: savedQuotations.length },
    });
    apis.quotationApi.getReviewedBills = async () => ({
      data: {
        bills: REVIEWED_BILLS,
        totalCount: REVIEWED_BILLS.length,
        totalAmount: 10000,
        customers: REVIEWED_CUSTOMERS,
      },
    });
    apis.quotationApi.createFromHeldBills = async (payload) => {
      createPayloads.push(payload);
      const selected = REVIEWED_BILLS.filter((b) => payload.heldBillIds.includes(b.id));
      const total = selected.reduce((sum, b) => sum + b.netTotal, 0);
      const created = {
        id: savedQuotations.length + 1,
        quotationNumber: `QT-2026-00000${savedQuotations.length + 1}`,
        status: payload.status || 'CREATED',
        customerId: 11,
        customerCode: 'CUST-A',
        customerName: 'Alpha Hardware',
        customerAddress: '12 Galle Road, Colombo',
        customerPhone: '0771112222',
        quotationDate: '2026-12-11',
        validUntil: null,
        subtotal: total,
        discountPercent: 0,
        discountAmount: 0,
        taxAmount: 0,
        totalAmount: total,
        sourceHeldBillIds: selected.map((b) => b.id),
        sourceHeldNumbers: selected.map((b) => b.heldNumber),
        sourceBillCount: selected.length,
        items: selected.flatMap((b) => b.items.map((i) => ({ ...i, sourceHeldNumber: b.heldNumber }))),
      };
      savedQuotations.unshift(created);
      return { data: created };
    };
    apis.quotationApi.updateFromHeldBills = async (id, payload) => {
      updatePayloads.push({ id, payload });
      const selected = REVIEWED_BILLS.filter((b) => payload.heldBillIds.includes(b.id));
      const total = selected.reduce((sum, b) => sum + b.netTotal, 0);
      const updated = {
        ...savedQuotations.find((q) => q.id === id),
        status: payload.status || 'CREATED',
        subtotal: total,
        totalAmount: total,
        sourceHeldBillIds: selected.map((b) => b.id),
        sourceHeldNumbers: selected.map((b) => b.heldNumber),
        sourceBillCount: selected.length,
        items: selected.flatMap((b) => b.items.map((i) => ({ ...i, sourceHeldNumber: b.heldNumber }))),
      };
      const idx = savedQuotations.findIndex((q) => q.id === id);
      if (idx >= 0) savedQuotations[idx] = updated;
      return { data: updated };
    };
    apis.quotationApi.downloadPdf = async (id, number) => {
      pdfDownloads.push({ id, number });
    };

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: QuotationView } = await server.ssrLoadModule('/src/views/QuotationView.jsx');

    await act(async () => {
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(ToastProvider, null, React.createElement(QuotationView))
        )
      );
    });
    await flush();

    // 1. Main table has NO tab switcher, NO onhold bills listed when quotations table is empty, and keeps Date Range.
    assert.equal(host.querySelector('[role="tablist"]'), null, 'Tab switcher should be absent');
    assert.match(host.querySelector('.onhold-directory-toolbar')?.textContent || '', /Date Range/);
    const emptyTableText = host.querySelector('table')?.textContent || '';
    assert.match(emptyTableText, /No Quotations Found/);
    assert.doesNotMatch(emptyTableText, /HLD-2026-000101/);
    assert.doesNotMatch(emptyTableText, /Valid Until/i);

    assert.equal(host.querySelector('.quotation-summary-bar'), null, 'Bottom summary bar should be removed');

    // 2. Open New Quotation workspace and confirm exact Create Invoice layout classes.
    const newQuotationBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent.includes('New Quotation')
    );
    await act(async () => {
      newQuotationBtn.click();
    });
    await flush();

    const workspace = host.querySelector('.quotation-builder-workspace');
    assert.ok(workspace);
    assert.ok(workspace.classList.contains('grn-page'), 'Workspace should carry grn-page');
    assert.ok(workspace.classList.contains('onhold-editor'), 'Workspace should carry onhold-editor');
    assert.ok(workspace.classList.contains('onhold-invoice-workspace'), 'Workspace should carry onhold-invoice-workspace');
    assert.ok(!workspace.classList.contains('onhold-review-workspace'), 'Workspace must not use row-oriented onhold-review-workspace');
    assert.ok(workspace.querySelector('.onhold-invoice-selectors.quotation-single-selector'));
    assert.ok(workspace.querySelector('.onhold-invoice-filter-row.quotation-bill-search-row'));

    // No Route, Date Range, Valid Until, Packing Count, Overall Discount, Remarks, Add Customer, or Walk-in controls.
    assert.equal(host.querySelector('input[aria-label="Quotation customer route"]'), null);
    assert.equal(host.querySelector('input[aria-label="Quotation discount percentage"]'), null);
    assert.equal(host.querySelector('.onhold-selected-packing'), null);
    assert.doesNotMatch(
      workspace.textContent || '',
      /Valid Until|Date Range|Packing Count|Overall Discount|Remarks|Add Customer|Walk-in/i
    );

    // Selected table matches Create Invoice 5-column layout.
    const selectedHeaders = [...workspace.querySelectorAll('.onhold-selected-table thead th')].map((th) =>
      th.textContent.trim()
    );
    assert.deepEqual(selectedHeaders, ['Onhold Bill', 'Bill Date', 'Staff', 'Amount', 'Actions']);

    // Reviewed onhold bills appear inside New Quotation.
    assert.equal(host.querySelectorAll('.onhold-invoice-bill-option').length, 3);

    // Select Alpha Hardware from existing-customer dropdown.
    const customerInput = host.querySelector('input[aria-label="Quotation existing customer"]');
    await act(async () => {
      customerInput.focus();
      customerInput.dispatchEvent(new window.Event('focus', { bubbles: true }));
      customerInput.click();
    });
    await flush(3);

    const alphaOption = [...document.querySelectorAll('button')].find(
      (b) => b.querySelector('.purchase-result-name')?.textContent?.trim() === 'Alpha Hardware'
    );
    assert.ok(alphaOption);
    await act(async () => {
      alphaOption.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }));
      alphaOption.click();
    });
    await flush(3);

    assert.equal(host.querySelector('.quotation-customer-totals-strip'), null);
    assert.equal(host.querySelectorAll('.onhold-invoice-bill-option').length, 2);

    // Select first bill and save as Draft first.
    await act(async () => {
      host.querySelector('button[aria-label="Select HLD-2026-000101"]').click();
    });
    await flush(2);
    const saveDraftBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Save Draft');
    assert.ok(saveDraftBtn && !saveDraftBtn.disabled, 'Expected enabled Save Draft button');
    await act(async () => {
      saveDraftBtn.click();
    });
    await flush();

    assert.equal(createPayloads.length, 1);
    assert.equal(createPayloads[0].status, 'DRAFT');
    assert.deepEqual(createPayloads[0].heldBillIds, [101]);

    // Draft appears in directory with DRAFT badge and Edit draft icon button.
    const draftTableText = host.querySelector('table')?.textContent || '';
    assert.match(draftTableText, /QT-2026-000001/);
    assert.match(draftTableText, /DRAFT/i);
    const editDraftBtn = host.querySelector('button[aria-label="Edit draft QT-2026-000001"]');
    assert.ok(editDraftBtn, 'Expected Edit draft row action');
    await act(async () => {
      editDraftBtn.click();
    });
    await flush();

    assert.match(host.querySelector('#create-quotation-title')?.textContent || '', /Edit Draft Quotation/);
    assert.match(host.querySelector('.onhold-invoice-selected')?.textContent || '', /Selected Onhold Bills \(1\)/);

    // Add All (2) and submit preview to finalize the draft to CREATED.
    const addAllBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Add All (2)'));
    await act(async () => {
      addAllBtn.click();
    });
    await flush(3);

    const openPreviewBtn = [...host.querySelectorAll('button')].find(
      (b) => b.textContent.trim() === 'Create Quotation' && !b.closest('dialog')
    );
    await act(async () => {
      openPreviewBtn.click();
    });
    await flush(3);

    const dialog = document.querySelector('dialog.quotation-preview-dialog');
    assert.ok(dialog && dialog.hasAttribute('open'));
    assert.doesNotMatch(dialog.textContent || '', /Valid Until/i);
    assert.ok(
      dialog.querySelector('.invoice-warehouse-breakdown .invoice-source-warehouse .invoice-source-bill'),
      'Preview dialog should render Invoice-style warehouse -> onhold bill breakdown'
    );
    assert.match(dialog.textContent || '', /HLD-2026-000101/);
    assert.match(dialog.textContent || '', /HLD-2026-000102/);

    await act(async () => {
      dialog.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
    await flush();

    assert.equal(updatePayloads.length, 1);
    assert.equal(updatePayloads[0].id, 1);
    assert.equal(updatePayloads[0].payload.customerId, 11);
    assert.equal(updatePayloads[0].payload.status, 'CREATED');
    assert.equal(updatePayloads[0].payload.validUntil, null);
    assert.equal(updatePayloads[0].payload.discountPercent, 0);
    assert.equal(updatePayloads[0].payload.notes, null);
    assert.deepEqual([...updatePayloads[0].payload.heldBillIds].sort((a, b) => a - b), [101, 102]);

    // 3. Details modal opens with Invoice-style warehouse -> onhold bill breakdown and Download PDF button.
    const modalBreakdown = document.querySelector('.invoice-warehouse-breakdown');
    assert.ok(modalBreakdown, 'Details modal should render .invoice-warehouse-breakdown');
    assert.ok(modalBreakdown.querySelector('.invoice-source-warehouse'), 'Details modal should group by warehouse');
    assert.equal(modalBreakdown.querySelectorAll('.invoice-source-bill').length, 2, 'Details modal should show 2 source bill blocks');
    const billBtnLabels = [...modalBreakdown.querySelectorAll('.invoice-source-heading button')].map((b) =>
      b.textContent.trim()
    );
    assert.deepEqual(billBtnLabels, ['HLD-2026-000101', 'HLD-2026-000102']);

    const modalDownloadBtn = [...document.querySelectorAll('button')].find((b) =>
      b.textContent.includes('Download PDF')
    );
    assert.ok(modalDownloadBtn);
    await act(async () => {
      modalDownloadBtn.click();
    });
    await flush(2);
    assert.deepEqual(pdfDownloads, [{ id: 1, number: 'QT-2026-000001' }]);

    const closeModalBtn = document.querySelector('button[aria-label="Close quotation details"]');
    await act(async () => {
      closeModalBtn.click();
    });
    await flush(2);

    const tableHeaders = [...host.querySelectorAll('table thead th')].map((th) => th.textContent.trim());
    assert.deepEqual(tableHeaders, ['QUOTATION NUMBER', 'CUSTOMER', 'AMOUNT (LKR)', 'DATE', 'STATUS', 'ACTIONS']);
    const populatedTable = host.querySelector('table')?.textContent || '';
    assert.match(populatedTable, /QT-2026-000001/);
    assert.match(populatedTable, /Alpha Hardware/);
    assert.ok(host.querySelector('button[aria-label="Download PDF QT-2026-000001"]'));

    assert.equal(host.querySelector('.quotation-summary-bar'), null);

    // Searching a non-matching customer empties results.
    const searchInput = host.querySelector('input[aria-label="Search quotations by customer or number"]');
    await act(async () => {
      setInputValue(searchInput, 'Beta Traders');
    });
    await flush(2);
    assert.match(host.querySelector('table')?.textContent || '', /No Quotations Match Your Filters/);
  } finally {
    await act(async () => {
      root.unmount();
    });
    await server.close();
    win.close();
  }
});
