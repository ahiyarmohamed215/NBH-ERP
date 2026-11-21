import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('Employee Edit popup shows correct active status and role search dropdown for easy selection', async () => {
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, IS_REACT_ACT_ENVIRONMENT: true });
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

    localStorage.setItem('nbh_token', `test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.sig`);
    apis.authApi.getMe = async () => ({
      data: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: ['USER_VIEW', 'USER_MANAGE'] },
    });

    const mockEmployees = [
      {
        id: 10,
        username: 'john.smith',
        fullName: 'John Smith',
        employeeCode: 'EMP-0010',
        phone: '+94 77 123 4567',
        email: 'john@example.com',
        isActive: true,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        roles: ['ROLE_SALES'],
        createdAt: '2025-01-15T00:00:00Z',
      },
      {
        id: 12,
        username: 'inactive.user',
        fullName: 'Inactive User',
        employeeCode: 'EMP-0012',
        phone: null,
        email: null,
        isActive: false,
        approvalStatus: 'APPROVED',
        status: 'INACTIVE',
        roles: ['ROLE_CASHIER'],
        createdAt: '2025-02-10T00:00:00Z',
      },
      {
        id: 99,
        username: 'super.admin',
        fullName: 'Super Administrator',
        employeeCode: 'EMP-0001',
        phone: '+94 77 000 0001',
        email: 'superadmin@example.com',
        isActive: true,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        roles: ['ROLE_SUPER_ADMIN'],
        createdAt: '2024-01-01T00:00:00Z',
      },
    ];

    apis.userApi.getAll = async () => ({ data: { content: mockEmployees } });
    apis.roleApi.getAll = async () => ({
      data: [
        { id: 1, name: 'ROLE_SALES', description: 'Sales Representative', status: 'ACTIVE' },
        { id: 2, name: 'ROLE_CASHIER', description: 'Cashier', status: 'ACTIVE' },
        { id: 3, name: 'ROLE_STAFF', description: 'General Staff', status: 'ACTIVE' },
      ],
    });

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: EmployeesHub } = await server.ssrLoadModule('/src/views/EmployeesHub.jsx');

    await act(async () => {
      root.render(
        React.createElement(AuthProvider, null,
          React.createElement(ToastProvider, null,
            React.createElement(EmployeesHub, { activeSubTab: 'list' })
          )
        )
      );
    });

    // Find John Smith's row in the table
    const rows = host.querySelectorAll('tbody tr');
    assert.ok(rows.length >= 2, 'Employees rendered in table');

    // Click Edit button for John Smith
    const editBtn = rows[0].querySelector('button[aria-label="Edit Employee"]');
    assert.ok(editBtn, 'Edit button exists for active employee');

    await act(async () => {
      editBtn.click();
    });

    // 1. Verify Edit Modal has opened
    const editorWorkspace = host.querySelector('.supplier-workspace-shell .allocation-workspace.supplier-editor');
    assert.ok(editorWorkspace, 'EmployeeEditorModal is displayed');

    // 1b. Verify Save Employee button is disabled when pristine
    const saveBtn = editorWorkspace.querySelector('button[type="submit"]');
    assert.ok(saveBtn, 'Save button exists in modal');
    assert.equal(saveBtn.disabled, true, 'Save Employee button is disabled until changes are made');

    // 2. Verify Status in Edit Popup shows ACTIVE (not INACTIVE)
    const summaryCard = editorWorkspace.querySelector('aside.allocation-receipt');
    assert.ok(summaryCard, 'Summary receipt exists');
    const statusBadge = summaryCard.querySelector('.erp-status-badge');
    assert.ok(statusBadge, 'StatusBadge exists in summary');
    assert.equal(statusBadge.getAttribute('data-status'), 'ACTIVE', 'Active employee displays ACTIVE status badge in edit popup');

    assert.equal(editorWorkspace.querySelector('select[name="status"]'), null, 'Account Status selector is removed from edit mode');

    // 3. Verify Role Search Bar Dropdown exists and works
    const roleSearchInput = editorWorkspace.querySelector('input[aria-label="Assign Role"]');
    assert.ok(roleSearchInput, 'Role search bar input exists');

    // Focus on the role search input to open dropdown
    await act(async () => {
      roleSearchInput.focus();
    });

    // Dropdown list should be displayed
    const dropdownList = document.querySelector('[role="listbox"][aria-label="Available roles"]');
    assert.ok(dropdownList, 'Role dropdown list opens when focused/clicked');
    assert.ok(dropdownList.textContent.includes('Cashier'), 'Dropdown contains Cashier role');
    const staffItem = dropdownList.querySelector('[data-role="ROLE_STAFF"]');
    assert.ok(staffItem.querySelector('.purchase-result-name').textContent.includes('Staff'), 'Dropdown shows the role name');
    assert.ok(staffItem.querySelector('.employee-role-code').textContent.includes('ROL-003'), 'Dropdown shows the role code on the right side');
    assert.ok(!staffItem.textContent.includes('General Staff'), 'Dropdown does not show description');

    // Filter roles by typing in the search input
    await act(async () => {
      roleSearchInput.value = 'cash';
      roleSearchInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      roleSearchInput.dispatchEvent(new window.Event('change', { bubbles: true }));
    });

    // Now clicking Cashier should toggle it
    const cashierItem = dropdownList.querySelector('[data-role="ROLE_CASHIER"]');
    assert.ok(cashierItem, 'Cashier role item is displayed in filtered dropdown');

    await act(async () => {
      cashierItem.click();
    });

    // Save button should now be enabled because roles changed
    assert.equal(saveBtn.disabled, false, 'Save Employee button becomes enabled after changing roles');

    // Assigned roles in summary should now reflect both Sales and Cashier
    const assignedRolesSummary = summaryCard.querySelector('.allocation-receipt-notes p');
    assert.ok(assignedRolesSummary.textContent.includes('Sales'), 'Summary contains Sales role');
    assert.ok(assignedRolesSummary.textContent.includes('Cashier'), 'Summary contains Cashier role');

    // 5. Test opening Edit popup for an inactive employee
    const closeBtn = editorWorkspace.querySelector('button[aria-label="Close employee editor"]');
    await act(async () => {
      closeBtn.click();
    });

    const freshRows = host.querySelectorAll('tbody tr');
    assert.ok(freshRows.length >= 2, 'Table rows re-rendered after closing modal');
    const inactiveEditBtn = freshRows[1].querySelector('button[aria-label="Edit Employee"]');
    assert.ok(inactiveEditBtn, 'Edit button exists for inactive employee');

    await act(async () => {
      inactiveEditBtn.click();
    });

    const inactiveEditor = host.querySelector('.supplier-workspace-shell .allocation-workspace.supplier-editor');
    assert.ok(inactiveEditor, 'EmployeeEditorModal opened for inactive user');
    const inactiveSummaryBadge = inactiveEditor.querySelector('aside.allocation-receipt .erp-status-badge');
    assert.equal(inactiveSummaryBadge.getAttribute('data-status'), 'INACTIVE', 'Inactive employee displays INACTIVE status badge in edit popup');

    assert.equal(inactiveEditor.querySelector('select[name="status"]'), null, 'Inactive employees also have no Account Status selector');

    // 6. Test Super Admin row: edit icon removed, keep only print icon
    const closeInactiveBtn = inactiveEditor.querySelector('button[aria-label="Close employee editor"]');
    await act(async () => {
      closeInactiveBtn.click();
    });

    const finalRows = host.querySelectorAll('tbody tr');
    assert.ok(finalRows.length >= 3, 'All employees rendered in table');

    // Row 2 is Super Administrator
    const superAdminRow = finalRows[2];
    assert.ok(superAdminRow.textContent.includes('Super Administrator'), 'Super Admin row found');

    const superAdminActions = superAdminRow.querySelector('td.erp-table-actions');
    assert.ok(superAdminActions, 'Actions column exists for super admin');

    const superAdminEditBtn = superAdminActions.querySelector('button[aria-label="Edit Employee"]');
    assert.equal(superAdminEditBtn, null, 'Edit icon is removed for Super Admin');

    const superAdminDeleteBtn = superAdminActions.querySelector('button[aria-label="Delete Employee"]');
    assert.equal(superAdminDeleteBtn, null, 'Delete icon is not present for Super Admin');

    const superAdminPrintBtn = superAdminActions.querySelector('button[aria-label="Print Employee Profile (A4)"]');
    assert.ok(superAdminPrintBtn, 'Print icon is present for Super Admin');

    const superAdminButtons = superAdminActions.querySelectorAll('button');
    assert.equal(superAdminButtons.length, 1, 'Only print icon is kept for Super Admin');

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) {
      delete globalThis[key];
    }
  }
});
