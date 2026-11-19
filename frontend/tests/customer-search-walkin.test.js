import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useState } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('CustomerSearch supports typing custom walk-in customer names', async () => {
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
    const { default: CustomerSearch } = await server.ssrLoadModule('/src/components/CustomerSearch.jsx');

    const sampleCustomers = [
      { id: 1, name: 'Apex Motors Ltd', code: 'CUST-001', phone: '0771234567' },
      { id: 2, name: 'Precision Engineering', code: 'CUST-002', phone: '0719876543' },
    ];

    let lastCustomerId = null;
    let lastCustomerName = null;

    function Harness() {
      const [customerId, setCustomerId] = useState('');
      const [customerName, setCustomerName] = useState('');

      return React.createElement(CustomerSearch, {
        id: 'test-customer-search',
        customers: sampleCustomers,
        value: customerId,
        customerName: customerName,
        allowCustom: true,
        onChange: (id) => {
          setCustomerId(id);
          lastCustomerId = id;
        },
        onTextChange: (name) => {
          setCustomerName(name);
          lastCustomerName = name;
        },
        onSelectCustomer: (c) => {
          if (!c) {
            setCustomerId('');
            lastCustomerId = '';
          }
        },
        placeholder: 'Search or type customer name (e.g. Walk-in)...',
      });
    }

    await act(async () => {
      root.render(React.createElement(Harness));
    });

    const setInputValue = async (input, val) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, val);
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    };

    const input = host.querySelector('#test-customer-search');
    assert.ok(input, 'CustomerSearch input should render');
    assert.equal(input.value, '');

    // 1. Type a walk-in customer name
    await setInputValue(input, 'Walk-in John');

    assert.equal(lastCustomerName, 'Walk-in John', 'onTextChange should receive typed name');

    // Check custom walk-in option appears in dropdown
    const customOption = host.querySelector('.purchase-result-custom-customer');
    assert.ok(customOption, 'Custom customer option should appear in dropdown');
    assert.match(customOption.textContent, /Use "Walk-in John" as Walk-in Customer/);

    // 2. Click the custom option
    await act(async () => {
      customOption.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    });

    assert.equal(input.value, 'Walk-in John', 'Input should keep custom walk-in name');
    assert.equal(lastCustomerId, '', 'CustomerId should remain empty for walk-in');

    // 3. Clear using X button
    const clearBtn = host.querySelector('.customer-search-clear');
    assert.ok(clearBtn, 'Clear button should be visible when custom name exists');

    await act(async () => {
      clearBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    });

    assert.equal(lastCustomerName, '', 'Clearing should reset customerName');
    assert.equal(lastCustomerId, '', 'Clearing should reset customerId');

    // 4. Select registered customer
    await setInputValue(input, 'Apex');

    const regOption = host.querySelector('[data-value="1"]');
    assert.ok(regOption, 'Registered customer option should appear');

    await act(async () => {
      regOption.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    });

    assert.equal(lastCustomerId, 1, 'Selecting registered customer sets customerId');
    assert.equal(lastCustomerName, 'Apex Motors Ltd', 'Selecting registered customer sets customerName');
  } finally {
    await server.close();
    root.unmount();
    host.remove();
  }
});

test('Quotation workstation creates quotation with typed walk-in customer name', async () => {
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

    const sampleCustomers = [
      { id: 1, name: 'Apex Motors Ltd', code: 'CUST-001', phone: '0771234567' },
    ];

    const sampleProducts = [
      { id: 10, name: 'Brake Disc Rotor', sku: 'BDR-100', barcode: '89012345', sellingPrice: 4500, costPrice: 3200, availableQuantity: 25, unitOfMeasure: 'PCS' },
    ];

    let createdPayload = null;

    apis.quotationApi.search = async () => ({ data: { content: [] } });
    apis.customerApi.getActive = async () => ({ data: sampleCustomers });
    apis.productApi.searchActive = async () => ({ data: { content: sampleProducts } });
    apis.inventoryApi.getBalances = async () => ({ data: { content: [] } });
    apis.quotationApi.create = async (payload) => {
      createdPayload = payload;
      return { data: { id: 999, quotationNumber: 'QT-2026-9999', ...payload } };
    };

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: InvoicingHub } = await server.ssrLoadModule('/src/views/InvoicingHub.jsx');

    await act(async () =>
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            ToastProvider,
            null,
            React.createElement(InvoicingHub, { activeSubTab: 'quotations' })
          )
        )
      )
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve, 80)));

    // Open + New Quotation
    const newQuotationBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('New Quotation'));
    assert.ok(newQuotationBtn, 'New Quotation button must be present');
    await act(async () => newQuotationBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    // Find customer input in workstation
    const custInput = host.querySelector('#quotation-customer-input');
    assert.ok(custInput, 'Quotation customer input must be present');

    // Type walk-in customer name
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(custInput, 'Walk-in Kamal');
      custInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });

    // Select custom walk-in customer option
    const walkInOption = host.querySelector('.purchase-result-custom-customer');
    assert.ok(walkInOption, 'Walk-in customer option should appear');
    await act(async () => {
      walkInOption.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    });

    // Add a product item via staging
    const prodInput = host.querySelector('.quotation-search-bar input');
    assert.ok(prodInput, 'Product search bar input must be present');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(prodInput, 'Brake');
      prodInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });

    // Select product from POS dropdown
    const prodRow = host.querySelector('.quotation-pos-row');
    assert.ok(prodRow, 'Product row should appear in POS dropdown');
    await act(async () => {
      prodRow.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true }));
      prodRow.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    // Click Add item to quotation
    const addBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Add Product to Table') || b.textContent.includes('Add to Table'));
    assert.ok(addBtn, 'Add to table button must be present');
    await act(async () => {
      addBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    // Create Quotation button should be enabled
    const createBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Create Quotation'));
    assert.ok(createBtn, 'Create Quotation button must be present');
    assert.equal(createBtn.disabled, false, 'Create Quotation button should not be disabled with walk-in customer');

    // Click Create Quotation
    await act(async () => {
      createBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
    });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    // Verify payload
    assert.ok(createdPayload, 'quotationApi.create must be called');
    assert.equal(createdPayload.customerId, null, 'customerId should be null for walk-in customer');
    assert.equal(createdPayload.customerName, 'Walk-in Kamal', 'customerName should be the typed walk-in customer');
    assert.equal(createdPayload.items.length, 1, 'items should include the added product');
  } finally {
    await server.close();
    root.unmount();
    host.remove();
  }
});
