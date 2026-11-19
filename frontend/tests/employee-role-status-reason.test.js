import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('Employee and Role status changes prompt for reason popup and show reason in detail views', async () => {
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
      data: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: ['USER_VIEW', 'USER_MANAGE', 'ROLE_VIEW', 'ROLE_MANAGE'] },
    });

    const mockEmployee = {
      id: 10,
      username: 'sarah.connor',
      fullName: 'Sarah Connor',
      employeeCode: 'EMP-0010',
      phone: '+94 77 111 2233',
      email: 'sarah@example.com',
      isActive: true,
      approvalStatus: 'APPROVED',
      status: 'ACTIVE',
      statusReason: null,
      roles: ['ROLE_SALES'],
      createdAt: '2025-01-15T00:00:00Z',
    };

    const mockRole = {
      id: 5,
      name: 'ROLE_TEST_OPERATOR',
      description: 'Test Operator description',
      status: 'ACTIVE',
      statusReason: null,
      permissions: ['PRODUCT_VIEW'],
    };

    let capturedUserStatusChange = null;
    apis.userApi.getAll = async () => ({ data: { content: [mockEmployee] } });
    apis.userApi.changeStatus = async (id, status, reason) => {
      capturedUserStatusChange = { id, status, reason };
      mockEmployee.isActive = status === 'ACTIVE';
      mockEmployee.status = status;
      mockEmployee.statusReason = reason;
      return { data: mockEmployee };
    };

    let capturedRoleStatusChange = null;
    apis.roleApi.getAll = async () => ({ data: [mockRole] });
    apis.roleApi.getPermissions = async () => ({ data: [{ name: 'PRODUCT_VIEW', module: 'PRODUCT' }] });
    apis.roleApi.changeStatus = async (id, status, reason) => {
      capturedRoleStatusChange = { id, status, reason };
      mockRole.status = status;
      mockRole.statusReason = reason;
      return { data: mockRole };
    };

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: EmployeesHub } = await server.ssrLoadModule('/src/views/EmployeesHub.jsx');
    const { default: RolesView } = await server.ssrLoadModule('/src/views/RolesView.jsx');

    // ==========================================
    // 1. TEST EMPLOYEE STATUS CHANGE WITH REASON
    // ==========================================
    await act(async () => {
      root.render(
        React.createElement(AuthProvider, null,
          React.createElement(ToastProvider, null,
            React.createElement(EmployeesHub, { activeSubTab: 'list' })
          )
        )
      );
    });

    // Locate employee table row and click it to open details modal
    const employeeRow = host.querySelector('tbody tr');
    assert.ok(employeeRow, 'Employee row found');

    await act(async () => {
      employeeRow.click();
    });

    // Details modal opens
    const detailsModal = host.querySelector('.supplier-inspection.supplier-floating-card');
    assert.ok(detailsModal, 'EmployeeDetailsModal opened');

    // Click Deactivate button
    const deactivateBtn = detailsModal.querySelector('button[aria-label="Deactivate Employee"]');
    assert.ok(deactivateBtn, 'Deactivate button exists in employee details');

    await act(async () => {
      deactivateBtn.click();
    });

    // Verify PurchasingStatusDialog is open
    const statusDialog = host.querySelector('.supplier-status-dialog');
    assert.ok(statusDialog, 'Status change dialog opened for Employee');
    assert.ok(statusDialog.textContent.includes('Sarah Connor') || statusDialog.textContent.includes('sarah.connor'), 'Dialog indicates employee');

    const reasonTextarea = statusDialog.querySelector('textarea[aria-label="Status change reason"]');
    assert.ok(reasonTextarea, 'Reason textarea exists');

    const confirmBtn = statusDialog.querySelector('button.supplier-status-confirm');
    assert.ok(confirmBtn, 'Confirm button exists');
    assert.ok(confirmBtn.disabled, 'Confirm button is disabled when reason is empty');

    const setTextarea = async (element, val) => {
      await act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(element, val);
        element.dispatchEvent(new window.Event('input', { bubbles: true }));
        element.dispatchEvent(new window.Event('change', { bubbles: true }));
      });
    };

    // Enter status reason
    await setTextarea(reasonTextarea, 'Employee taking extended leave of absence');

    assert.equal(confirmBtn.disabled, false, 'Confirm button enabled once reason is entered');

    await act(async () => {
      confirmBtn.click();
    });

    // Verify API called with proper reason
    assert.ok(capturedUserStatusChange, 'userApi.changeStatus was invoked');
    assert.equal(capturedUserStatusChange.id, 10);
    assert.equal(capturedUserStatusChange.status, 'INACTIVE');
    assert.equal(capturedUserStatusChange.reason, 'Employee taking extended leave of absence');

    // Verify Status reason is now displayed in Employee Details popup view
    const updatedDetailsModal = host.querySelector('.supplier-inspection.supplier-floating-card');
    assert.ok(updatedDetailsModal, 'EmployeeDetailsModal remains open or re-rendered');
    assert.ok(updatedDetailsModal.textContent.includes('Status reason'), 'Details modal displays "Status reason" label');
    assert.ok(updatedDetailsModal.textContent.includes('Employee taking extended leave of absence'), 'Details modal displays the status change reason');

    // Close details modal
    const closeEmployeeModalBtn = updatedDetailsModal.querySelector('button[data-close]');
    assert.ok(closeEmployeeModalBtn, 'Close button exists in details modal');
    await act(async () => {
      closeEmployeeModalBtn.click();
    });

    // ==========================================
    // 2. TEST ROLE STATUS CHANGE WITH REASON
    // ==========================================
    await act(async () => {
      root.render(
        React.createElement(AuthProvider, null,
          React.createElement(ToastProvider, null,
            React.createElement(RolesView, null)
          )
        )
      );
    });

    // Locate role card and click to open viewing modal
    const roleLink = host.querySelector('[aria-label="View permissions for ROLE_TEST_OPERATOR"]');
    assert.ok(roleLink, 'Role table links to its permissions');

    await act(async () => {
      roleLink.click();
    });

    // Role view modal opens
    const roleModal = host.querySelector('.role-view-dialog');
    assert.ok(roleModal, 'Role details modal opened');

    const deactivateRoleBtn = roleModal.querySelector('button[aria-label="Deactivate Role"]');
    assert.ok(deactivateRoleBtn, 'Deactivate Role button exists in role modal');

    await act(async () => {
      deactivateRoleBtn.click();
    });

    // Verify status dialog opened for role
    const roleStatusDialog = host.querySelector('.supplier-status-dialog');
    assert.ok(roleStatusDialog, 'Status change dialog opened for Role');
    assert.ok(roleStatusDialog.textContent.includes('ROLE_TEST_OPERATOR'), 'Dialog shows role name');

    const roleReasonTextarea = roleStatusDialog.querySelector('textarea[aria-label="Status change reason"]');
    assert.ok(roleReasonTextarea, 'Role reason textarea exists');

    const roleConfirmBtn = roleStatusDialog.querySelector('button.supplier-status-confirm');
    assert.ok(roleConfirmBtn.disabled, 'Confirm button disabled without reason');

    // Enter reason
    await setTextarea(roleReasonTextarea, 'Role deprecated pending security review');

    assert.equal(roleConfirmBtn.disabled, false, 'Confirm enabled with reason');

    await act(async () => {
      roleConfirmBtn.click();
    });

    // Verify roleApi.changeStatus called
    assert.ok(capturedRoleStatusChange, 'roleApi.changeStatus was invoked');
    assert.equal(capturedRoleStatusChange.id, 5);
    assert.equal(capturedRoleStatusChange.status, 'INACTIVE');
    assert.equal(capturedRoleStatusChange.reason, 'Role deprecated pending security review');

    // Verify Status Reason appears in role details popup
    const updatedRoleModal = host.querySelector('.role-view-dialog');
    assert.ok(updatedRoleModal, 'Role modal remains visible');
    assert.ok(updatedRoleModal.textContent.includes('Status Reason:'), 'Role modal displays "Status Reason:" section');
    assert.ok(updatedRoleModal.textContent.includes('Role deprecated pending security review'), 'Role modal displays the recorded reason');

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
  }
});
