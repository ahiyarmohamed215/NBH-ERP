import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('customer directory supports filters, drafts and groups without customer history', async () => {
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
  const host = document.createElement('div'); document.body.append(host);
  const root = createRoot(host);
  try {
    const apis = await server.ssrLoadModule('/src/api/apiClient.js');
    for (const [name, api] of Object.entries(apis)) {
      if (!name.endsWith('Api') || !api || typeof api !== 'object') continue;
      for (const method of Object.keys(api)) if (typeof api[method] === 'function') api[method] = async () => ({ data: [] });
    }
    localStorage.setItem('nbh_token', `header.${Buffer.from(JSON.stringify({ exp: 2200000000 })).toString('base64url')}.signature`);
    apis.authApi.getMe = async () => ({ data: { username: 'admin', roles: ['ROLE_ADMIN'] } });
    apis.customerGroupApi.getAll = async () => ({ data: [{ id: 9, groupName: 'Test customer group', customerIds: [1], isActive: true }] });
    const directory = [
      { id: 1, name: 'Active customer', customerCode: 'C-1', isActive: true, creditLimit: 25000, currentBalance: 10000, advanceBalance: 12000, createdAt: '2026-10-01T10:00:00', updatedAt: '2026-12-01T10:00:00' },
      { id: 2, name: 'Hidden customer', customerCode: 'C-2', isActive: false, createdAt: '2026-10-02T10:00:00' },
      { id: 6, name: 'Saved draft', customerCode: 'C-6', isActive: false, draft: true, createdAt: '2026-10-03T10:00:00' },
    ];
    apis.customerApi.getAll = async config => {assert.equal(config.params.includeInactive, true); return {data: directory};};
    let savedDraft;
    apis.customerApi.update = async (id, payload) => {savedDraft = payload; Object.assign(directory.find(c => c.id === id), payload, {isActive: !payload.draft}); return {data: {}};};
    let statusRequest;
    apis.customerApi.changeStatus = async (id, status, reason) => {
      statusRequest = {id, status, reason};
      const customer = directory.find(customer => customer.id === id);
      Object.assign(customer, {isActive: status === 'ACTIVE', statusReason: reason});
      return {data: customer};
    };
    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: CustomersHub } = await server.ssrLoadModule('/src/views/CustomersHub.jsx');
    await act(async () => root.render(React.createElement(AuthProvider, null, React.createElement(ToastProvider, null, React.createElement(CustomersHub)))));
    assert.ok(host.textContent.includes('Active customer'));
    assert.ok(host.textContent.includes('Hidden customer'));
    assert.ok(host.querySelector('tbody tr').textContent.includes('Saved draft'), 'Newest created customer is first, regardless of later edits to older customers');
    const newCustomerButton = Array.from(host.querySelectorAll('button')).find(button => button.textContent.includes('New Customer'));
    assert.ok(newCustomerButton.closest('.employee-directory-toolbar-search-container').querySelector('[aria-label="Search customers"]'), 'New Customer sits beside search');
    assert.equal(host.querySelector('.erp-page-header .customers-new-button'), null);
    assert.ok(host.querySelector('.customer-list-toolbar.employee-directory-toolbar'), 'Customer list uses the same toolbar component as customer groups');

    assert.equal(host.querySelectorAll('thead th').length, 7);
    assert.ok(host.querySelector('thead').textContent.includes('CUSTOMER NAME & CODE'));
    assert.equal(host.querySelector('[title="View customer details"]'), null);
    assert.ok(!host.querySelector('thead').textContent.includes('CREDIT LIMIT'));
    const choose = async (label, value) => {
      await act(async () => host.querySelector(`[aria-label="${label}"]`).click());
      await act(async () => document.querySelector(`[role="option"][data-value="${value}"]`).click());
    };
    await choose('Customer status filter', 'INACTIVE');
    assert.ok(host.querySelector('tbody').textContent.includes('Hidden customer'));
    assert.ok(!host.querySelector('tbody').textContent.includes('Saved draft'));
    await choose('Customer status filter', 'DRAFT');
    assert.ok(host.querySelector('tbody').textContent.includes('Saved draft'));
    assert.ok(!host.querySelector('tbody').textContent.includes('Active customer'));
    await act(async () => host.querySelector('tbody tr').click());
    await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Continue Draft')).click());
    await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === 'Save Draft').click());
    assert.equal(savedDraft.draft, true);
    await act(async () => host.querySelector('tbody tr').click());
    await act(async () => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Continue Draft')).click());
    assert.ok([...host.querySelectorAll('button')].some(b => b.textContent === 'Activate Customer'));
    await act(async () => host.querySelector('form').dispatchEvent(new window.Event('submit', {bubbles:true,cancelable:true})));
    assert.equal(savedDraft.draft, false);
    assert.ok(!host.querySelector('tbody').textContent.includes('Saved draft'), 'activated draft leaves the draft filter');
    await act(async () => host.querySelector('[title="Reset all filters to default"]').click());
    await choose('Customer group filter', '9');
    assert.ok(!host.querySelector('tbody').textContent.includes('Hidden customer'));
    await act(async () => host.querySelector('[title="Reset all filters to default"]').click());
    const customerRow = [...host.querySelectorAll('tbody tr')].find((r) => r.textContent.includes('Active customer'));
    const rowStatusBadge = customerRow.querySelector('.erp-status-badge');
    assert.equal(rowStatusBadge.tagName, 'SPAN', 'Customer list status label is display only');
    await act(async () => rowStatusBadge.click());
    assert.equal(host.querySelector('[aria-label="Change Customer status"]'), null, 'Clicking customer table status label does not open status dialog');
    assert.ok(host.querySelector('.modal-backdrop [aria-label="Customer details"]'), 'Clicking status label on row opens customer details modal');
    assert.equal(host.querySelector('.modal-backdrop .erp-status-badge').tagName, 'SPAN', 'Customer details status label is display only');
    await act(async () => host.querySelector('[aria-label="Close customer details"]').click());
    await act(async () => customerRow.click());
    const customerPopup = host.querySelector('.modal-backdrop');
    assert.ok(customerPopup.querySelector('.master-details-modal.master-details-uniform'));
    assert.ok(customerPopup.textContent.includes('Credit Limit'));
    const detailLabels = Array.from(customerPopup.querySelectorAll('.master-details-grid dt')).map(label => label.textContent);
    assert.ok(detailLabels.includes('Advance Balance'), 'Available advance replaces the outstanding balance field');
    assert.ok(!detailLabels.includes('Outstanding Balance'), 'Only one balance field is displayed');
    assert.ok(customerPopup.textContent.includes('2,000.00'), 'Balance displays the remaining advance after offsetting outstanding');
    assert.ok(!detailLabels.includes('Customer ID'), 'Customer ID is removed from popup');

    assert.ok(!customerPopup.textContent.includes('View Financial History'), 'Customer popup has no history button');
    assert.ok(customerPopup.textContent.includes('25,000.00'));
    assert.equal(customerPopup.querySelectorAll('[title="Print Customer Statement (A4)"]').length, 1, 'Customer popup has only its footer print');
    assert.ok(customerPopup.querySelector('[aria-label="Delete Customer"]'), 'Customer popup includes Delete');
    await act(async () => Array.from(customerPopup.querySelectorAll('button')).find(button => button.textContent.includes('Deactivate Customer')).click());
    const statusDialog = host.querySelector('[aria-label="Change Customer status"]');
    assert.ok(statusDialog.classList.contains('supplier-status-dialog'), 'Customer status uses employee/GRN reason dialog');
    const confirmStatus = statusDialog.querySelector('[aria-label="Confirm status change"]');
    assert.equal(confirmStatus.disabled, true, 'Status change requires a reason');
    await act(async () => {
      const textarea = statusDialog.querySelector('[aria-label="Status change reason"]');
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(textarea, 'Account temporarily closed');
      textarea.dispatchEvent(new window.Event('input', {bubbles:true}));
    });
    await act(async () => { confirmStatus.click(); await new Promise(resolve => setTimeout(resolve, 30)); });
    assert.deepEqual(statusRequest, {id:1, status:'INACTIVE', reason:'Account temporarily closed'});
    assert.equal(host.querySelector('[aria-label="Change Customer status"]'), null);
    assert.ok(host.querySelector('[aria-label="Customer details"]').textContent.includes('Account temporarily closed'), 'Saved status reason appears in customer details');
    await act(async () => host.querySelector('[aria-label="Close customer details"]').click());
    await act(async () => Array.from(host.querySelectorAll('tbody tr')).find(row => row.textContent.includes('Active customer')).click());
    assert.ok(host.querySelector('[aria-label="Customer details"]').textContent.includes('Account temporarily closed'), 'Reason remains after reopening customer');
    await act(async () => host.querySelector('[aria-label="Customer details"] [aria-label="Delete Customer"]').click());
    assert.ok(host.querySelector('[aria-label="Delete customer"]'), 'Popup Delete opens standard deletion confirmation');
    await act(async () => host.querySelector('[aria-label="Close deletion confirmation"]').click());

    assert.equal(host.querySelector('[title="View Customer History & Ledger"]'), null, 'Customer list has no history action');
    assert.ok(!Array.from(host.querySelectorAll('button')).some(button => button.textContent.includes('Customer History')), 'History tab is removed');
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Customer Groups').click());
    await act(async () => [...host.querySelectorAll('span')].find((b) => b.textContent.includes('View Group Details')).click());
    const editGroupBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Edit Customer Group'));
    assert.ok(editGroupBtn);
    assert.ok(host.querySelector('.customer-group-dialog').textContent.includes('Print'));
    assert.ok(host.querySelector('.customer-group-dialog [title="Close"]'));
    assert.equal(host.querySelector('.modal-backdrop').querySelectorAll('[title="Print Customer Group (A4)"]').length, 1, 'Group popup has one print button matching Inventory Allocation');
  } finally {
    await act(async () => new Promise(resolve => setTimeout(resolve, 5100)));
    await act(async () => root.unmount()); await server.close(); await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});
