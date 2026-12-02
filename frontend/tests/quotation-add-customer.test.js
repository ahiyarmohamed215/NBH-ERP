import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

const quotationStyles = fs.readFileSync(path.resolve(import.meta.dirname, '../src/views/QuotationView.css'), 'utf8');

test('quotation workstation Add Customer provides temporary walk-in customer without creating in customer table', async () => {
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

    let customerApiCreateCalled = false;
    apis.customerApi.getAll = async () => ({ data: [] });
    apis.customerApi.create = async () => {
      customerApiCreateCalled = true;
      throw new Error('customerApi.create should not be called for walk-in quotation customers');
    };

    apis.productApi.searchActive = async () => ({ data: [] });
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
            React.createElement(QuotationView)
          )
        )
      )
    );

    await act(async () => new Promise((resolve) => setTimeout(resolve, 80)));

    // 1. Enter the workstation
    const newQuotationBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('New Quotation'));
    assert.ok(newQuotationBtn, 'New Quotation button must exist');
    await act(async () => newQuotationBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    // 2. Locate small "Add Customer" button right beside Customer Name * in .quotation-label-row
    const labelRow = host.querySelector('.quotation-label-row');
    assert.ok(labelRow, 'quotation-label-row should exist');
    assert.match(labelRow.textContent, /Customer Name \*/);
    const addCustomerBtn = labelRow.querySelector('.quotation-add-customer-btn');
    assert.ok(addCustomerBtn, 'Add Customer button should exist beside customer label');
    assert.match(addCustomerBtn.textContent, /Add Customer/i);
    assert.ok(addCustomerBtn.classList.contains('sales-return-add-reason'), 'Should have sales-return-add-reason class');

    // 3. Click button to open popup
    await act(async () => addCustomerBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    const modal = host.querySelector('.quotation-customer-dialog');
    assert.ok(modal, 'Add Customer popup should be open');
    assert.match(modal.querySelector('.erp-dialog-title').textContent, /Add Customer/);
    assert.match(quotationStyles, /\.quotation-customer-dialog\s*\{[\s\S]*max-width:\s*calc\(440px \+ 1in\)/, 'Add Customer dialog width is increased by 1 inch');

    const nameInput = modal.querySelector('input[aria-label="Customer name"]');
    const phoneInput = modal.querySelector('input[aria-label="Customer phone number"]');
    const emailInput = modal.querySelector('input[aria-label="Customer email address"]');
    const addressInput = modal.querySelector('textarea[aria-label="Customer address"]');

    assert.ok(nameInput, 'Name input must exist');
    assert.ok(phoneInput, 'Phone input must exist');
    assert.ok(emailInput, 'Email input must exist');
    assert.ok(addressInput, 'Address textarea must exist');

    const fill = async (input, value) => {
      const prototype = input.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(input, value);
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    };

    // 4. Fill customer details and submit
    await act(async () => {
      await fill(nameInput, 'Ravi Fernando Auto');
      await fill(phoneInput, '0771122334');
      await fill(emailInput, 'ravi@autoworks.lk');
      await fill(addressInput, '12 Galle Road, Moratuwa');
    });

    const submitBtn = modal.querySelector('.quotation-save-customer-btn');
    assert.ok(submitBtn, 'Save customer button must exist');

    await act(async () => submitBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    // 5. Verify customerApi.create was NOT called (no record added to customer table)
    assert.equal(customerApiCreateCalled, false, 'customerApi.create must NOT be called for temporary walk-in customer');

    // 6. Verify popup closed
    assert.equal(host.querySelector('.quotation-customer-dialog'), null, 'Popup should close after saving');

    // 7. Verify CustomerSearch in workstation now displays the walk-in customer name
    const customerSearchInput = host.querySelector('#quotation-customer-input');
    assert.ok(customerSearchInput, 'Customer search input should exist');
    assert.equal(customerSearchInput.value, 'Ravi Fernando Auto', 'Selected customer name should match');

    // 8. Verify no extra customer details pill is displayed below the search bar (name only in search bar)
    const walkinBadge = host.querySelector('.quotation-walkin-info');
    assert.equal(walkinBadge, null, 'Customer details pill below search bar must NOT be shown');

    // 9. Verify Valid Until displays 2-digit year format (e.g. "28 Dec 26")
    const validityTrigger = host.querySelector('.quotation-validity-col .date-picker-trigger');
    assert.ok(validityTrigger, 'Valid Until date picker trigger should exist');
    assert.match(validityTrigger.textContent.trim(), /^\d{1,2} [A-Za-z]+ \d{2}$/, 'Valid Until defaults to compact DD Mon YY format');
    const hiddenValidInput = host.querySelector('.quotation-validity-col input');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(hiddenValidInput, '2026-12-28');
      hiddenValidInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    assert.equal(validityTrigger.textContent.trim(), '28 Dec 26', 'Valid Until formats 2026-12-28 as 28 Dec 26');
  } finally {
    await server.close();
    act(() => root.unmount());
    host.remove();
  }
});
