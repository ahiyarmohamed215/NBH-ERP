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
    apis.customerGroupApi.getAll = async () => ({
      data: [
        { id: 9, groupCode: 'GRP-009', groupName: 'Test customer group', customerIds: [1], assignedStaffId: 5, assignedStaffName: 'Kasun Perera', assignedStaffCode: 'EMP-0005', isActive: true, status: 'ACTIVE' },
        { id: 12, groupCode: 'GRP-012', groupName: 'Second active group', customerIds: [], assignedStaffId: 5, assignedStaffName: 'Kasun Perera', assignedStaffCode: 'EMP-0005', isActive: true, status: 'ACTIVE' },
        { id: 10, groupCode: 'GRP-010', groupName: 'Inactive customer group', customerIds: [2], assignedStaffId: 6, assignedStaffName: 'Nimal Silva', assignedStaffCode: 'EMP-0006', isActive: false, status: 'INACTIVE' },
        { id: 11, groupCode: 'GRP-011', groupName: 'Draft customer group', customerIds: [], isActive: false, isDraft: true, status: 'DRAFT' },
      ],
    });
    const directory = [
      { id: 1, name: 'Active customer', customerCode: 'C-1', isActive: true, creditLimit: 25000, currentBalance: 10000, advanceBalance: 12000, createdAt: '2026-10-01T10:00:00', updatedAt: '2026-12-01T10:00:00' },
      { id: 2, name: 'Hidden customer', customerCode: 'C-2', isActive: false, createdAt: '2026-10-02T10:00:00' },
      { id: 6, name: 'Saved draft', customerCode: 'C-6', isActive: false, draft: true, createdAt: '2026-10-03T10:00:00' },
    ];
    apis.customerApi.getAll = async config => {assert.equal(config.params.includeInactive, true); return {data: directory};};
    let createdCustomer;
    apis.customerApi.create = async payload => {
      createdCustomer = payload;
      const next = { id: 99, ...payload, customerCode: 'C-99', isActive: !payload.draft, createdAt: '2026-12-02T10:00:00' };
      directory.unshift(next);
      return { data: next };
    };
    let savedDraft, updatedCustomerCall;
    apis.customerApi.update = async (id, payload) => {
      savedDraft = payload;
      updatedCustomerCall = { id, payload };
      const target = directory.find(c => c.id === id);
      Object.assign(target, payload, { isActive: target.draft ? !payload.draft : target.isActive });
      return { data: target };
    };
    let statusRequest;
    apis.customerApi.changeStatus = async (id, status, reason) => {
      statusRequest = {id, status, reason};
      const customer = directory.find(customer => customer.id === id);
      Object.assign(customer, {isActive: status === 'ACTIVE', statusReason: reason});
      return {data: customer};
    };
    const { readFile } = await import('node:fs/promises');
    const popupCss = document.createElement('style');
    popupCss.textContent = (await Promise.all([
      'components/PurchaseInspectionModal.css',
      'components/MasterDetailsModal.css',
      'views/CustomersHub.css',
    ].map(path => readFile(new URL('../src/' + path, import.meta.url), 'utf8')))).join('\n');
    document.head.append(popupCss);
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
    assert.deepEqual(
      Array.from(host.querySelectorAll('thead th')).map(th => th.textContent.trim()),
      ['CUSTOMER', 'ASSIGNED STAFF', 'CONTACT PERSON', 'PHONE NUMBER', 'ADDRESS', 'STATUS', 'ACTIONS']
    );
    assert.equal(host.querySelector('[aria-label="Customer group filter"]'), null, 'All Groups filter is removed');
    const activeRow = [...host.querySelectorAll('tbody tr')].find(r => r.textContent.includes('Active customer'));
    const hiddenRow = [...host.querySelectorAll('tbody tr')].find(r => r.textContent.includes('Hidden customer'));
    assert.ok(activeRow.querySelectorAll('td')[1].textContent.includes('Kasun Perera') && activeRow.querySelectorAll('td')[1].textContent.includes('EMP-0005'), 'Assigned staff column displays staff name and code together');
    assert.equal(hiddenRow.querySelectorAll('td')[1].textContent.trim(), 'Unassigned', 'Customers without active staff assignment show Unassigned');
    assert.equal(host.querySelector('[title="View customer details"]'), null);
    assert.ok(!host.querySelector('thead').textContent.includes('CREDIT LIMIT'));
    const choose = async (label, value) => {
      await act(async () => host.querySelector(`[aria-label="${label}"]`).click());
      await act(async () => document.querySelector(`[role="option"][data-value="${value}"]`).click());
    };
    await choose('Customer status filter', 'INACTIVE');
    assert.ok(host.querySelector('tbody').textContent.includes('Hidden customer'));
    assert.ok(!host.querySelector('tbody').textContent.includes('Saved draft'));
    const inactiveEditIcon = host.querySelector('tbody tr [aria-label="Edit Customer"]');
    assert.ok(inactiveEditIcon && inactiveEditIcon.disabled === false, 'Inactive customer row keeps Edit Customer icon enabled');
    await act(async () => host.querySelector('tbody tr').click());
    const inactiveEditPopupBtn = [...host.querySelectorAll('[aria-label="Customer management actions"] button')].find(b => b.textContent.trim() === 'Edit Customer');
    assert.ok(inactiveEditPopupBtn && inactiveEditPopupBtn.disabled === false, 'Inactive customer details popup enables Edit Customer button');
    await act(async () => inactiveEditPopupBtn.click());
    assert.ok(host.querySelector('#customer-editor-title')?.textContent.includes('Edit Customer'));
    assert.ok(host.querySelector('[aria-label="Customer summary"] .erp-status-badge[data-status="INACTIVE"]'), 'Editing an inactive customer displays INACTIVE status in summary');
    await act(async () => host.querySelector('form').dispatchEvent(new window.Event('submit', {bubbles:true,cancelable:true})));
    assert.equal(updatedCustomerCall?.id, 2, 'Submitting edit updates the inactive customer');
    assert.ok(host.querySelector('tbody').textContent.includes('Hidden customer'), 'Edited inactive customer remains INACTIVE');
    await choose('Customer status filter', 'DRAFT');
    assert.ok(host.querySelector('tbody').textContent.includes('Saved draft'));
    assert.ok(!host.querySelector('tbody').textContent.includes('Active customer'));
    await act(async () => host.querySelector('tbody tr').click());
    const draftPopupActions = [...host.querySelectorAll('[aria-label="Customer management actions"] button')].map(b => b.textContent.trim());
    assert.deepEqual(draftPopupActions, ['Continue Draft', 'Delete Customer'], 'Draft customer popup only allows editing (Continue Draft) or deleting, with no Activate/Deactivate status button');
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
    const searchInput = host.querySelector('[aria-label="Search customers"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(searchInput, 'EMP-0005');
      searchInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    assert.ok(host.querySelector('tbody').textContent.includes('Active customer'));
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
    const customerDialog = customerPopup.querySelector('.customer-details-modal');
    assert.ok(customerPopup.querySelector('.master-details-modal.master-details-uniform'));
    assert.equal(window.getComputedStyle(customerDialog).maxWidth, '1088px', 'Customer popup width is reduced by 2 inches from 1280px to 1088px');
    assert.equal(window.getComputedStyle(customerDialog).height, 'auto', 'Customer popup sizes cleanly to aligned content height');
    assert.equal(window.getComputedStyle(customerDialog.querySelector('.master-details-grid')).gridTemplateColumns, 'repeat(3, minmax(0, 1fr))', 'Details grid aligns cleanly in 3 balanced columns');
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
    assert.equal(host.querySelector('[aria-label="Delete customer"]'), null);
    assert.ok(host.querySelector('[aria-label="Customer details"]'), 'Closing delete dialog keeps customer popup open');
    await act(async () => host.querySelector('[aria-label="Customer details"] [aria-label="Delete Customer"]').click());
    await act(async () => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(host.querySelector('[aria-label="Delete customer"]'), null);
    assert.ok(host.querySelector('[aria-label="Customer details"]'), 'Pressing Escape on delete dialog keeps customer popup open');
    await act(async () => host.querySelector('[aria-label="Close customer details"]').click());

    await act(async () => Array.from(host.querySelectorAll('button')).find(b => b.textContent.includes('New Customer')).click());
    const nameInput = host.querySelector('input[name="name"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(nameInput, 'Grouped Customer');
      nameInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      nameInput.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    const editorGroupSearch = host.querySelector('[aria-label="Assign Customer Group"]');
    await act(async () => editorGroupSearch.focus());
    assert.equal(document.querySelector('[data-group-id="10"]'), null, 'Inactive group not shown in New Customer group dropdown');
    assert.equal(document.querySelector('[data-group-id="11"]'), null, 'Draft group not shown in New Customer group dropdown');
    await act(async () => document.querySelector('[data-group-id="9"]').click());
    await act(async () => document.querySelector('[data-group-id="12"]').click());
    await act(async () => host.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
    assert.deepEqual(createdCustomer.customerGroupIds, [9, 12], 'Creating customer sends multiple selected active group IDs');
    assert.equal(createdCustomer.customerGroupId, 9);

    assert.equal(host.querySelector('[title="View Customer History & Ledger"]'), null, 'Customer list has no history action');
    assert.ok(!Array.from(host.querySelectorAll('button')).some(button => button.textContent.includes('Customer History')), 'History tab is removed');
    await act(async () => [...host.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Customer Groups').click());
    await act(async () => [...host.querySelectorAll('span')].find((b) => b.textContent.includes('View Group Details')).click());
    const editGroupBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Edit Customer Group'));
    assert.ok(editGroupBtn);
    assert.ok(host.querySelector('.customer-group-dialog').textContent.includes('Print'));
    assert.ok(host.querySelector('.customer-group-dialog [title="Close"]'));
    assert.equal(host.querySelector('.modal-backdrop').querySelectorAll('[title="Print Customer Group (A4)"]').length, 1, 'Group popup has one print button matching Inventory Allocation');
    await act(async () => host.querySelector('[aria-label="Delete Customer Group"]').click());
    assert.ok(host.querySelector('[aria-label="Delete customer group"]'), 'Group popup Delete opens deletion confirmation');
    await act(async () => host.querySelector('[aria-label="Close deletion confirmation"]').click());
    assert.equal(host.querySelector('[aria-label="Delete customer group"]'), null);
    assert.ok(host.querySelector('.customer-group-dialog[aria-label="Customer Group Details"]'), 'Closing group delete dialog keeps group popup open');
    await act(async () => host.querySelector('[aria-label="Delete Customer Group"]').click());
    await act(async () => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(host.querySelector('[aria-label="Delete customer group"]'), null);
    assert.ok(host.querySelector('.customer-group-dialog[aria-label="Customer Group Details"]'), 'Pressing Escape on group delete dialog keeps group popup open');
  } finally {
    await act(async () => new Promise(resolve => setTimeout(resolve, 5100)));
    await act(async () => root.unmount()); await server.close(); await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});
