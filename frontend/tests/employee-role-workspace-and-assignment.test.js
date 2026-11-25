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
      roles: ['ROLE_DISPATCHER'], // Effective role access must not override explicit assignment IDs.
    };

    const mockRole1 = {
      id: 1,
      name: 'ROLE_DISPATCHER',
      roleCode: 'ROL-001',
      description: 'Handles dispatch coordination and gate passes',
      status: 'ACTIVE',
      statusReason: null,
      permissions: ['DELIVERY_DISPATCH', 'DELIVERY_VIEW'],
      employeeIds: [101, 999], // Older role responses can retain deleted employee IDs.
    };

    const mockSuperAdminRole = {
      id: 99,
      name: 'ROLE_SUPER_ADMIN',
      roleCode: 'ROL-000',
      description: 'Super Administrator with unrestricted access',
      status: 'ACTIVE',
      statusReason: null,
      permissions: ['DELIVERY_DISPATCH', 'DELIVERY_VIEW', 'INVENTORY_VIEW'],
      employeeIds: [],
    };

    const mockRoleUnassigned = {
      id: 3,
      name: 'ROLE_TESTER',
      roleCode: 'ROL-003',
      description: 'QA Tester',
      status: 'ACTIVE',
      statusReason: null,
      permissions: ['INVENTORY_VIEW'],
      employeeIds: [],
    };

    let createdRolePayload = null;
    let updatedRolePayload = null;

    apis.roleApi.getAll = async () => ({ data: [mockRole1, mockSuperAdminRole, mockRoleUnassigned] });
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

    apis.roleApi.getAll = async () => ({data: []});
    await act(async () => host.querySelector('[aria-label="Refresh roles"]').click());
    assert.ok(host.querySelector('.directory-empty-state .sales-table-is-empty'), 'Role empty state uses the customer list empty table styling');
    assert.ok(host.querySelector('.role-directory-cards-scroll-empty'), 'Empty panel fills the available role directory area');
    assert.ok(host.textContent.includes('No Roles Found'));
    apis.roleApi.getAll = getRoles;
    await act(async () => host.querySelector('[aria-label="Refresh roles"]').click());
    const roleSearchInput = host.querySelector('[aria-label="Search employee roles"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(roleSearchInput, 'no matching role');
      roleSearchInput.dispatchEvent(new window.Event('input', {bubbles:true}));
    });
    assert.ok(host.querySelector('.directory-empty-state').textContent.includes('No Roles Match Your Filters'));
    await act(async () => host.querySelector('[aria-label="Clear search text"]').click());

    const roleRows = host.querySelectorAll('.role-directory-card');
    assert.ok(roleRows.length >= 1, 'One role card rendered');

    const rowText = roleRows[0].textContent;
    assert.ok(rowText.includes('ROLE_DISPATCHER'), 'Card shows role title');
    assert.ok(rowText.includes('ROL-001'), 'Card shows role code');
    assert.ok(rowText.includes('1'), 'Card shows 1 staff count');

    // Verify super admin role card has NO Edit button and NO Delete button
    const superAdminCard = Array.from(roleRows).find(c => c.textContent.includes('ROLE_SUPER_ADMIN'));
    assert.ok(superAdminCard, 'Super admin role card rendered');
    assert.equal(superAdminCard.querySelector('button[title="Edit Role & Permissions"]'), null, 'Super admin card has no Edit button');
    assert.equal(superAdminCard.querySelector('button[title="Delete Role"]'), null, 'Super admin card has no Delete button');

    // Verify dispatcher role card HAS Edit button and Delete button
    const dispatcherCard = Array.from(roleRows).find(c => c.textContent.includes('ROLE_DISPATCHER'));
    assert.ok(dispatcherCard.querySelector('button[title="Edit Role & Permissions"]'), 'Dispatcher role card has Edit button');
    const dispatcherDeleteBtn = dispatcherCard.querySelector('button[title="Delete Role"]');
    assert.ok(dispatcherDeleteBtn, 'Dispatcher role card has Delete button');

    // Clicking delete on dispatcher (which has assigned staff) raises warning toast and does not delete
    await act(async () => {
      dispatcherDeleteBtn.click();
    });
    assert.equal(host.querySelector('.glass-modal[role="dialog"]'), null, 'Delete dialog not opened when staff assigned');

    // Also check super admin popup view has NO Edit button and NO Delete button
    await act(async () => {
      superAdminCard.click();
    });
    const superAdminModal = host.querySelector('.role-view-dialog');
    assert.ok(superAdminModal, 'Super admin view modal opened');
    assert.equal(superAdminModal.querySelector('button[aria-label="Edit Role & Permissions"]'), null, 'Super admin details popup has no Edit button');
    assert.equal(superAdminModal.querySelector('button[aria-label="Delete Role"]'), null, 'Super admin details popup has no Delete button');
    await act(async () => {
      superAdminModal.querySelector('button[aria-label="Close role details"]').click();
    });

    // Verify unassigned role card and popup delete dialog
    const testerCard = Array.from(host.querySelectorAll('.role-directory-card')).find(c => c.textContent.includes('ROLE_TESTER'));
    assert.ok(testerCard, 'Tester role card rendered');
    assert.ok(testerCard.querySelector('button[title="Delete Role"]'), 'Tester role card has Delete button');
    await act(async () => {
      testerCard.click();
    });
    const testerModal = host.querySelector('.role-view-dialog');
    assert.ok(testerModal, 'Tester modal opened');
    const testerDeleteBtn = testerModal.querySelector('button[aria-label="Delete Role"]');
    assert.ok(testerDeleteBtn, 'Tester details popup has Delete button');
    assert.ok(testerDeleteBtn.textContent.includes('Delete'), 'Delete Role button has Delete text');
    await act(async () => {
      testerDeleteBtn.click();
    });
    const deleteDialog = host.querySelector('.glass-modal[role="dialog"]') || host.querySelector('.supplier-status-dialog');
    assert.ok(deleteDialog, 'Delete confirmation dialog opened');
    assert.equal(host.querySelector('.role-view-dialog'), null, 'Details popup closed when delete dialog opened');
    await act(async () => {
      deleteDialog.querySelector('button[aria-label="Close deletion confirmation"]').click();
    });
    assert.equal(host.querySelector('.glass-modal[role="dialog"]'), null, 'Delete dialog closed on cancel');

    // 2. Click Dispatcher Role Card to open Workspace View Mode
    await act(async () => {
      dispatcherCard.click();
    });

    const workspace = host.querySelector('.role-view-dialog');
    assert.ok(workspace, 'Role Workspace opens in inline view mode (no modal backdrop)');
    assert.ok(workspace.textContent.includes('ROLE_DISPATCHER'), 'Workspace header shows role name');
    assert.ok(workspace.textContent.includes('ROL-001'), 'Workspace header shows role code');

    // Verify Delete Role button exists in popup view
    const viewDeleteBtn = workspace.querySelector('button[aria-label="Delete Role"]');
    assert.ok(viewDeleteBtn, 'Delete Role button exists in popup view');
    assert.ok(viewDeleteBtn.textContent.includes('Delete'), 'Delete Role button text is Delete');

    // Verify assigned staff table is removed in View mode as requested
    assert.equal(workspace.querySelector('table'), null, 'Assigned staff table removed from role popup view');
    assert.ok(workspace.querySelector('.erp-status-badge'), 'Status badge is displayed in the upper right header');

    // Verify clicking assigned staff detail opens staff popup
    const staffDetailBtn = workspace.querySelector('button[aria-label*="assigned staff"]');
    assert.ok(staffDetailBtn, 'Clickable assigned staff detail button found');
    assert.equal(staffDetailBtn.getAttribute('aria-label'), 'View 1 assigned staff', 'Count uses explicit assignment IDs');
    await act(async () => {
      staffDetailBtn.click();
    });
    const staffModal = host.querySelector('.role-assigned-staff-modal');
    assert.ok(staffModal, 'Assigned staff sub-modal opened');
    assert.ok(staffModal.textContent.includes('EMP-0101'), 'Assigned staff code rendered in sub-modal');
    assert.ok(staffModal.textContent.includes('John Doe'), 'Assigned staff name rendered in sub-modal');
    assert.ok(!staffModal.textContent.includes('Alice Smith'), 'Inherited or stale role names do not add unassigned staff');
    await act(async () => {
      staffModal.querySelector('button[aria-label="Close assigned staff popup"]').click();
    });
    assert.equal(host.querySelector('.role-assigned-staff-modal'), null, 'Assigned staff modal closed');

    // Verify clicking permissions detail opens permissions popup
    const permDetailBtn = workspace.querySelector('button[aria-label*="permissions"]');
    assert.ok(permDetailBtn, 'Clickable permissions detail button found');
    await act(async () => {
      permDetailBtn.click();
    });
    const permModal = host.querySelector('.role-permissions-modal');
    assert.ok(permModal, 'Permissions sub-modal opened');
    const permCards = permModal.querySelectorAll('.role-permission-option');
    assert.equal(permCards.length, 2, 'Popup shows each granted permission as a card');
    assert.equal(permModal.querySelectorAll('.role-permission-group').length, 1, 'Permissions grouped under module headers');
    assert.equal(permModal.querySelector('.role-permission-group h4').textContent, 'Delivery');
    assert.equal(permModal.querySelector('button.role-permission-option'), null, 'View cards are read only');
    await act(async () => {
      permModal.querySelector('button[aria-label="Close permissions popup"]').click();
    });
    assert.equal(host.querySelector('.role-permissions-modal'), null, 'Permissions modal closed');

    // 3. Switch to Edit Mode
    const editRoleBtn = workspace.querySelector('button[aria-label="Edit Role & Permissions"]');
    assert.ok(editRoleBtn, 'Edit Role button exists in view mode');

    await act(async () => {
      editRoleBtn.click();
    });

    // Re-query edit workspace from host
    const editDialog = host.querySelector('.role-create-workspace-shell .role-view-dialog') || host.querySelector('.role-view-dialog');
    assert.ok(editDialog, 'Edit workspace dialog rendered');
    assert.equal(host.querySelector('.modal-backdrop'), null, 'Edit workspace has no popup backdrop (full page like GRN)');
    assert.equal(Array.from(editDialog.querySelectorAll('button')).find(b => b.textContent.includes('Back to View')), undefined, 'Back to View button removed');
    assert.ok(editDialog.textContent.includes('Update Employee Role: ROLE_DISPATCHER'), 'Edit mode title rendered');
    assert.ok(Array.from(editDialog.querySelectorAll('button')).some(button => button.textContent.trim() === 'Assign Staff (1)'), 'Edit staff count excludes deleted employees absent from directory');

    // Verify role name is editable
    const editRoleNameInput = editDialog.querySelector('#edit-role-name') || editDialog.querySelector('input[aria-label="Role name"]');
    assert.ok(editRoleNameInput, 'Role name input exists in edit mode');
    assert.equal(editRoleNameInput.disabled, false, 'Role name input is editable in edit mode');
    await act(async () => { Array.from(editDialog.querySelectorAll('button')).find(button => button.textContent.includes('Assign Permissions')).click(); });
    assert.match(editDialog.querySelector('.role-workspace-permission-count').textContent, /Permissions:/);
    const permission = editDialog.querySelector('button[aria-label="Inventory View"]');
    assert.ok(permission, 'Permissions have accessible selectable cards');
    await act(async () => { permission.click(); });
    assert.equal(permission.getAttribute('aria-pressed'), 'true', 'Clicking permission selects it');
    await act(async () => { permission.click(); });
    await act(async () => { Array.from(editDialog.querySelectorAll('button')).find(button => button.textContent.includes('Assign Staff')).click(); });
    assert.match(editDialog.querySelector('.role-workspace-permission-count').textContent, /Assigned staff:/);
    assert.ok(!editDialog.querySelector('.role-workspace-permission-count').textContent.includes('Permissions:'));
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

    // Both tabs are available during role creation, with permissions first
    const assignStaffBtn = Array.from(createDialog.querySelectorAll('button')).find(b => b.textContent.includes('Assign Staff'));
    assert.ok(assignStaffBtn, 'Assign Staff is available during role creation');
    const configPermBtn = Array.from(createDialog.querySelectorAll('button')).find(b => b.textContent.includes('Configure Permissions'));
    assert.ok(configPermBtn, 'Configure Permissions tab is present and active during role creation');
    assert.equal(createDialog.querySelector('.role-assignment-tabs button'), configPermBtn, 'Permissions is the first tab');

    const createPermission = name => createDialog.querySelector(`button.role-permission-option[aria-label="${name}"]`);
    const permissionSearch = createDialog.querySelector('input[aria-label="Search role permissions"]');
    assert.ok(permissionSearch, 'Permission search is accessible');
    assert.equal(createPermission('Delivery Dispatch').querySelector('strong').textContent, 'Dispatch');
    await act(async () => { createPermission('Delivery Dispatch').click(); });
    assert.equal(createPermission('Delivery Dispatch').getAttribute('aria-pressed'), 'true');
    assert.ok(createPermission('Delivery Dispatch').querySelector('.role-permission-tick svg'), 'Selected card shows a tick');
    await act(async () => {
      nativeSet.call(permissionSearch, 'delivery view');
      permissionSearch.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    assert.equal(createDialog.querySelectorAll('.role-permission-option').length, 1, 'Search accepts readable names with spaces');
    const selectResults = createDialog.querySelector('.role-permission-select-all');
    await act(async () => { selectResults.click(); });
    assert.equal(createPermission('Delivery View').getAttribute('aria-pressed'), 'true');
    await act(async () => {
      nativeSet.call(permissionSearch, '');
      permissionSearch.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    assert.equal(createPermission('Delivery Dispatch').getAttribute('aria-pressed'), 'true', 'Selecting search results preserves previous permissions');
    assert.equal(createPermission('Inventory View').getAttribute('aria-pressed'), 'false', 'Unrelated permissions remain unselected');

    await act(async () => { assignStaffBtn.click(); });
    assert.equal(createDialog.querySelector('.role-permission-option'), null, 'Staff tab replaces the permissions panel');
    const createStaffSearch = createDialog.querySelector('input[aria-label="Search employees to assign to role"]');
    await act(async () => { createStaffSearch.focus(); });
    assert.equal(createDialog.querySelector('[data-candidate-staff-id="103"]'), null, 'Inactive staff excluded in create mode');
    const createStaffCandidate = createDialog.querySelector('[data-candidate-staff-id="102"]');
    assert.ok(createStaffCandidate, 'Active staff can be assigned to new roles');
    await act(async () => { createStaffCandidate.click(); });
    assert.match(createDialog.querySelector('.role-workspace-permission-count').textContent, /Assigned staff:.*1/s);
    await act(async () => { configPermBtn.click(); });
    assert.equal(createPermission('Delivery Dispatch').getAttribute('aria-pressed'), 'true', 'Permissions survive tab changes');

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
    assert.deepEqual(createdRolePayload.permissions.sort(), ['DELIVERY_DISPATCH', 'DELIVERY_VIEW']);
    assert.deepEqual(createdRolePayload.employeeIds, [102], 'Staff assignments saved with new role');

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
  }
});
