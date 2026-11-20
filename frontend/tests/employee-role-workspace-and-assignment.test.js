import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('Employee Roles page functions like delivery route page with cards, inline workspace, and staff assignment', async () => {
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
      data: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: ['ROLE_VIEW', 'ROLE_MANAGE', 'USER_VIEW'] },
    });

    const mockStaff1 = {
      id: 101,
      username: 'john.doe',
      fullName: 'John Doe',
      employeeCode: 'EMP-0101',
      phone: '+94 77 123 4567',
      email: 'john@example.com',
      isActive: true,
      roles: ['ROLE_DISPATCHER'],
    };

    const mockStaff2 = {
      id: 102,
      username: 'alice.smith',
      fullName: 'Alice Smith',
      employeeCode: 'EMP-0102',
      phone: '+94 77 987 6543',
      email: 'alice@example.com',
      isActive: true,
      roles: [],
    };

    const mockRole1 = {
      id: 1,
      name: 'ROLE_DISPATCHER',
      roleCode: 'ROL-001',
      description: 'Handles dispatch coordination and gate passes',
      status: 'ACTIVE',
      statusReason: null,
      permissions: ['DELIVERY_DISPATCH', 'DELIVERY_VIEW'],
      employeeIds: [101],
    };

    let createdRolePayload = null;
    let updatedRolePayload = null;

    apis.roleApi.getAll = async () => ({ data: [mockRole1] });
    apis.roleApi.getPermissions = async () => ({
      data: [
        { name: 'DELIVERY_DISPATCH', module: 'DELIVERY', description: 'Dispatch delivery vehicles' },
        { name: 'DELIVERY_VIEW', module: 'DELIVERY', description: 'View delivery trips' },
        { name: 'INVENTORY_VIEW', module: 'INVENTORY', description: 'View inventory items' },
      ],
    });
    apis.userApi.getAll = async () => ({ data: { content: [mockStaff1, mockStaff2, { ...mockStaff2, id: 103, fullName: 'Inactive Staff', isActive: false }, { ...mockStaff2, id: 104, fullName: 'Pending Staff', approvalStatus: 'PENDING' }, { ...mockStaff2, id: 105, fullName: 'Draft Staff', status: 'DRAFT' }] } });

    apis.roleApi.create = async (payload) => {
      createdRolePayload = payload;
      const newRole = {
        id: 2,
        name: payload.name,
        roleCode: payload.roleCode || 'ROL-002',
        description: payload.description,
        status: payload.status || 'ACTIVE',
        permissions: payload.permissions,
        employeeIds: payload.employeeIds,
      };
      return { data: newRole };
    };

    apis.roleApi.update = async (id, payload) => {
      updatedRolePayload = { id, payload };
      return { data: { ...mockRole1, ...payload } };
    };

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: RolesView } = await server.ssrLoadModule('/src/views/RolesView.jsx');

    await act(async () => {
      root.render(
        React.createElement(AuthProvider, null,
          React.createElement(ToastProvider, null,
            React.createElement(RolesView, null)
          )
        )
      );
    });

    // 1. Verify Directory Header, Toolbar and Table Rows
    const headerTitle = host.querySelector('.erp-dialog-title');
    assert.equal(headerTitle, null, 'Heading and sub-scene banner removed as requested');

    const createBtn = host.querySelector('button[aria-label="New Employee Role"]');
    assert.ok(createBtn && createBtn.textContent.includes('New Employee Role'), 'New Employee Role button present beside search bar');

    const refreshCalls = [];
    const getRoles = apis.roleApi.getAll;
    apis.roleApi.getAll = async (params, config) => {
      refreshCalls.push(config);
      return getRoles(params, config);
    };
    await act(async () => {
      host.querySelector('button[aria-label="Refresh roles"]').click();
    });
    assert.equal(refreshCalls.length, 1, 'Refresh button reloads roles');
    assert.deepEqual(refreshCalls[0], { force: true, skipCache: true, skipDedupe: true }, 'Manual refresh bypasses cached and in-flight responses');
    apis.roleApi.getAll = getRoles;

    const roleRows = host.querySelectorAll('.role-directory-card');
    assert.ok(roleRows.length >= 1, 'One role card rendered');

    const rowText = roleRows[0].textContent;
    assert.ok(rowText.includes('ROLE_DISPATCHER'), 'Card shows role title');
    assert.ok(rowText.includes('ROL-001'), 'Card shows role code');
    assert.ok(rowText.includes('1'), 'Card shows 1 staff count');

    // 2. Click Role Card to open Workspace View Mode
    await act(async () => {
      roleRows[0].click();
    });

    const workspace = host.querySelector('.role-view-dialog');
    assert.ok(workspace, 'Role Workspace opens in inline view mode (no modal backdrop)');
    assert.ok(workspace.textContent.includes('ROLE_DISPATCHER'), 'Workspace header shows role name');
    assert.ok(workspace.textContent.includes('ROL-001'), 'Workspace header shows role code');

    // Verify assigned staff table in View mode
    const staffRow = workspace.querySelector('table tbody tr');
    assert.ok(staffRow, 'Staff table row rendered');
    assert.ok(staffRow.textContent.includes('EMP-0101'), 'Assigned staff employee code rendered');
    assert.ok(staffRow.textContent.includes('John Doe'), 'Assigned staff full name rendered');

    // 3. Switch to Edit Mode
    const editRoleBtn = workspace.querySelector('button[aria-label="Edit Role & Permissions"]');
    assert.ok(editRoleBtn, 'Edit Role button exists in view mode');

    await act(async () => {
      editRoleBtn.click();
    });

    // Re-query edit modal from host
    const editDialog = host.querySelector('.modal-backdrop .role-view-dialog');
    assert.ok(editDialog, 'Edit modal dialog rendered in backdrop');
    assert.ok(editDialog.textContent.includes('Update Employee Role: ROLE_DISPATCHER'), 'Edit mode title rendered');
    await act(async () => { Array.from(editDialog.querySelectorAll('button')).find(button => button.textContent.includes('Assign Permissions')).click(); });
    const permission = editDialog.querySelector('input[aria-label="Inventory View"]');
    assert.ok(permission, 'Permissions have readable labels and checkboxes');
    await act(async () => { permission.click(); });
    assert.ok(permission.checked, 'Clicking permission selects it');
    await act(async () => { permission.click(); });
    await act(async () => { Array.from(editDialog.querySelectorAll('button')).find(button => button.textContent.includes('Assign Staff')).click(); });
    await act(async () => { editDialog.querySelector('input[aria-label="Search employees to assign to role"]').focus(); });
    assert.equal(editDialog.querySelector('[data-candidate-staff-id="103"]'), null, 'Inactive staff cannot be selected');
    assert.equal(editDialog.querySelector('[data-candidate-staff-id="104"]'), null, 'Pending staff cannot be selected');
    assert.equal(editDialog.querySelector('[data-candidate-staff-id="105"]'), null, 'Draft staff cannot be selected');

    const searchToAssign = editDialog.querySelector('input[aria-label="Search employees to assign to role"]');
    assert.ok(searchToAssign, 'Live staff assignment search bar rendered in edit mode');

    // Type in live search to assign Alice Smith
    const nativeSet = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    await act(async () => {
      nativeSet.call(searchToAssign, 'alice');
      searchToAssign.dispatchEvent(new window.Event('input', { bubbles: true }));
      searchToAssign.dispatchEvent(new window.Event('focus', { bubbles: true }));
    });

    // Autocomplete dropdown candidate
    const candidateItem = editDialog.querySelector('[data-candidate-staff-id="102"]');
    assert.ok(candidateItem, 'Alice Smith candidate found in autocomplete dropdown');

    await act(async () => {
      candidateItem.click();
    });

    // Now assigned staff table should show 2 staff rows
    const editStaffRows = editDialog.querySelectorAll('table tbody tr');
    assert.equal(editStaffRows.length, 2, 'Two staff members now assigned in edit form');

    await act(async () => { editDialog.querySelector('button[aria-label="Unassign Alice Smith"]').click(); });
    const removalDialog = host.querySelector('[aria-label="Confirm remove assigned employee"]');
    assert.ok(removalDialog, 'Removing assigned staff asks for confirmation');
    assert.equal(editDialog.querySelectorAll('table tbody tr').length, 2, 'Staff stays assigned until confirmed');
    await act(async () => { Array.from(removalDialog.querySelectorAll('button')).find(button => button.textContent === 'Cancel').click(); });
    assert.equal(editDialog.querySelectorAll('table tbody tr').length, 2, 'Cancel keeps the employee assigned');

    // Submit update
    const updateSubmitBtn = Array.from(editDialog.querySelectorAll('button')).find((b) => b.textContent.includes('Update Employee Role'));
    assert.ok(updateSubmitBtn, 'Update Employee Role submit button found');

    await act(async () => {
      updateSubmitBtn.click();
      await new Promise((r) => setTimeout(r, 100));
    });

    assert.ok(updatedRolePayload, 'roleApi.update called');
    assert.equal(updatedRolePayload.id, 1);
    assert.ok(updatedRolePayload.payload.employeeIds.includes(101) && updatedRolePayload.payload.employeeIds.includes(102), 'Both staff IDs sent in payload');

    // 4. Test Create Role from Directory
    const closeBtn = host.querySelector('.purchase-inspection-close') || Array.from(host.querySelectorAll('button')).find((b) => b.textContent.trim() === 'Close');
    assert.ok(closeBtn, 'Close button in view mode present');
    await act(async () => {
      closeBtn.click();
    });

    const newCreateBtn = host.querySelector('button[aria-label="New Employee Role"]');
    assert.ok(newCreateBtn, 'New Employee Role button present in directory');
    await act(async () => {
      newCreateBtn.click();
    });

    const createDialog = host.querySelector('.role-create-workspace-shell .role-create-workspace');
    assert.ok(createDialog, 'Create role renders as inline workspace');
    assert.equal(host.querySelector('.modal-backdrop'), null, 'Create role has no popup backdrop');
    assert.equal(host.querySelector('.master-toolbar'), null, 'Directory toolbar is hidden while creating a role');
    assert.ok(createDialog.textContent.includes('New Employee Role'), 'Create mode title displayed');

    // Set role name
    const roleNameInput = createDialog.querySelector('input[placeholder="e.g. WAREHOUSE_SUPERVISOR"]');
    assert.ok(roleNameInput, 'Role name input found');
    await act(async () => {
      nativeSet.call(roleNameInput, 'CUSTOM_MANAGER');
      roleNameInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });

    // Submit Create
    const createSubmitBtn = Array.from(createDialog.querySelectorAll('button')).find((b) => b.textContent.includes('Create Employee Role') && b.type === 'button');
    assert.ok(createSubmitBtn, 'Create Employee Role submit button found');
    await act(async () => {
      createSubmitBtn.click();
      await new Promise((r) => setTimeout(r, 100));
    });

    assert.ok(createdRolePayload, 'roleApi.create called');
    assert.equal(createdRolePayload.name, 'CUSTOM_MANAGER');

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
  }
});
