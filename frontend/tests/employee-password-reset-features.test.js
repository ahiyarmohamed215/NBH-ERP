import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('Password Reset features: active status check, status filter (Pending, Cancelled, Changed), DateRangePicker like GRN, Change Password button, auto mail composer, GRN popup theme', async () => {
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, sessionStorage: window.sessionStorage, IS_REACT_ACT_ENVIRONMENT: true });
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

    const mockRequests = [
      {
        id: 201,
        username: 'alice.active',
        fullName: 'Alice Active',
        employeeCode: 'EMP-0201',
        email: 'alice@example.com',
        phone: '+94 77 111 2222',
        passwordResetRequested: true,
        resetStatus: 'PENDING',
        isActive: true,
        passwordResetNotes: 'Reset requested by user on 2026-11-20T10:00:00Z',
        createdAt: '2026-11-20T10:00:00Z',
      },
      {
        id: 202,
        username: 'bob.cancelled',
        fullName: 'Bob Cancelled',
        employeeCode: 'EMP-0202',
        email: 'bob@example.com',
        phone: '+94 77 333 4444',
        passwordResetRequested: false,
        resetStatus: 'CANCELLED',
        isActive: true,
        passwordResetNotes: 'Reset request cancelled on 2026-11-19T14:30:00Z',
        createdAt: '2026-11-19T14:30:00Z',
      },
      {
        id: 203,
        username: 'charlie.changed',
        fullName: 'Charlie Changed',
        employeeCode: 'EMP-0203',
        email: 'charlie@example.com',
        phone: '+94 77 555 6666',
        passwordResetRequested: false,
        resetStatus: 'CHANGED',
        isActive: true,
        passwordResetNotes: 'Password changed by administrator on 2026-11-18T09:15:00Z',
        createdAt: '2026-11-18T09:15:00Z',
      },
    ];

    let resetPasswordCalledWith = null;
    apis.userApi.resetPassword = async (id, pwd) => {
      resetPasswordCalledWith = { id, pwd };
      return { data: { success: true } };
    };

    let cancelCalledWith = null;
    apis.userApi.cancelPasswordReset = async (id) => {
      cancelCalledWith = id;
      return { data: { success: true } };
    };

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: PasswordResetRequestsView } = await server.ssrLoadModule('/src/views/PasswordResetRequestsView.jsx');

    await act(async () => {
      root.render(
        React.createElement(AuthProvider, null,
          React.createElement(ToastProvider, null,
            React.createElement(PasswordResetRequestsView, {
              requests: mockRequests,
              loading: false,
              refreshing: false,
              canManage: true,
              onRefresh: async () => {},
            })
          )
        )
      );
    });

    // 1. Verify Stats Cards
    const statsGrid = host.querySelector('.password-reset-stats-grid');
    assert.ok(statsGrid, 'Stats grid is rendered');
    assert.ok(statsGrid.textContent.includes('Total Requests'), 'Shows Total Requests card');
    assert.ok(statsGrid.textContent.includes('Pending'), 'Shows Pending card');
    assert.ok(statsGrid.textContent.includes('Cancelled'), 'Shows Cancelled card');
    assert.ok(statsGrid.textContent.includes('Changed'), 'Shows Changed card');

    // 2. Verify Status Dropdown Filter has required options: All Statuses, Pending, Cancelled, Changed
    // and DOES NOT have "All Requests"
    const statusSelectTrigger = host.querySelector('button[title*="status"]');
    assert.ok(statusSelectTrigger, 'Status filter trigger exists');

    await act(async () => {
      statusSelectTrigger.click();
    });

    const options = [...document.querySelectorAll('[role="option"]')];
    const optionLabels = options.map(o => o.textContent.trim());
    assert.deepEqual(
      optionLabels,
      ['All Statuses', 'Pending', 'Cancelled', 'Changed'],
      'Status filter options are All Statuses, Pending, Cancelled, Changed'
    );
    assert.equal(optionLabels.includes('All Requests'), false, 'Old "All Requests" is removed');

    await act(async () => {
      statusSelectTrigger.click();
    });

    // 3. Verify Date Range Picker like GRN is present
    const dateRange = host.querySelector('.date-range-trigger');
    assert.ok(dateRange, 'Date range filter like GRN is present');

    // 4. Verify Action Column: KeyRound icon button is removed and replaced by "Change Password" button
    const oldIconAction = host.querySelector('.erp-table-icon-action[title*="Reset password"]');
    assert.equal(oldIconAction, null, 'KeyRound icon button is removed from action column');

    const changePwdBtns = [...host.querySelectorAll('.employee-change-password-action, button')].filter(b => b.textContent.trim() === 'Change Password');
    assert.ok(changePwdBtns.length > 0, '"Change Password" button is present in action column');

    // 5. Click "Change Password" to open popup modal
    await act(async () => {
      changePwdBtns[0].click();
    });

    const modal = host.querySelector('.modal-backdrop');
    assert.ok(modal, 'Change password popup modal opens');
    assert.ok(modal.textContent.includes('Change Employee Password'), 'Modal has Change Employee Password title');
    assert.ok(modal.textContent.includes('alice@example.com'), 'Displays employee email');

    // 6. Verify Cancel button and Cross icon in popup use GRN theme styling
    const closeBtn = modal.querySelector('.purchase-inspection-close, [aria-label="Close reset password"]');
    assert.ok(closeBtn, 'Close cross icon exists');
    assert.equal(closeBtn.style.borderRadius, '6px', 'Cross icon uses 6px border radius matching GRN');

    const cancelBtn = [...modal.querySelectorAll('button')].find(b => b.textContent.trim() === 'Cancel');
    assert.ok(cancelBtn, 'Cancel button exists in modal');
    assert.equal(cancelBtn.style.borderRadius, '6px', 'Cancel button uses 6px border radius matching GRN');
    assert.equal(cancelBtn.style.height, '36px', 'Cancel button uses 36px height matching GRN');

    const updateBtn = [...modal.querySelectorAll('button')].find(b => b.textContent.trim() === 'Update Password');
    assert.ok(updateBtn, 'Update Password button exists in modal');
    assert.equal(updateBtn.style.borderRadius, '6px', 'Update Password button uses 6px radius matching GRN');
    assert.ok(updateBtn.style.backgroundColor === '#0284c7' || updateBtn.style.backgroundColor === 'rgb(2, 132, 199)', 'Update Password button uses primary blue');

    // 7. Test Updating password & auto-open email composer
    let capturedMailto = null;
    window.open = (url) => {
      capturedMailto = url;
      return null;
    };
    try {
      Object.defineProperty(window.location, 'href', {
        set(val) { capturedMailto = val; },
        get() { return capturedMailto || ''; },
        configurable: true,
      });
    } catch {
      // ignore if location.href cannot be redefined
    }

    const pwdInput = modal.querySelector('#reset-temporary-password');
    assert.ok(pwdInput, 'Password input exists');

    await act(async () => {
      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      nativeSetter?.call(pwdInput, 'Temporary!99Z');
      pwdInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      pwdInput.dispatchEvent(new window.Event('change', { bubbles: true }));
    });

    const form = modal.querySelector('form');
    await act(async () => {
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });

    assert.deepEqual(resetPasswordCalledWith, { id: 201, pwd: 'Temporary!99Z' }, 'resetPassword API was called with employee id and new password');
    assert.ok(capturedMailto && capturedMailto.startsWith('mailto:alice%40example.com'), 'Auto-opens email composer for employee email');
    assert.ok(capturedMailto.includes('subject=Your%20ERP%20temporary%20password'), 'Includes prefilled subject in email');
    assert.ok(capturedMailto.includes('Temporary!99Z'), 'Includes temporary password credentials in body');

    // 8. Test Cancelling a request
    const cancelRequestBtn = host.querySelector('button[aria-label*="Cancel reset request"]');
    assert.ok(cancelRequestBtn, 'Cancel request action button exists for pending request');

    await act(async () => {
      cancelRequestBtn.click();
    });

    const confirmModal = host.querySelector('#cancel-reset-title')?.closest('[role="dialog"]');
    assert.ok(confirmModal, 'Confirm cancel request dialog opens');
    const confirmBtn = [...confirmModal.querySelectorAll('button')].find(b => b.textContent.trim() === 'Cancel Request');
    assert.ok(confirmBtn, 'Confirm Cancel Request button exists');

    await act(async () => {
      confirmBtn.click();
    });

    assert.equal(cancelCalledWith, 201, 'cancelPasswordReset API called for employee 201');

    // 8b. Verify clicking table row opens popup view like employee popup view with details and buttons
    const rows = [...host.querySelectorAll('tbody tr')];
    assert.ok(rows.length > 0, 'Table rows exist');
    await act(async () => {
      rows[0].click();
    });

    const rowModal = host.querySelector('.modal-backdrop.master-details-backdrop');
    assert.ok(rowModal, 'Popup view opens when clicking table row');
    assert.ok(rowModal.querySelector('.master-details-grid'), 'Popup view contains master-details grid');
    assert.ok(rowModal.textContent.includes('Staff code'), 'Displays Staff code');
    assert.ok(rowModal.textContent.includes('Assigned roles'), 'Displays Assigned roles');
    assert.ok(rowModal.textContent.includes('Request date'), 'Displays Request date');
    assert.ok(rowModal.textContent.includes('alice@example.com'), 'Displays employee email in details');

    // Verify buttons in the popup view
    const modalActions = rowModal.querySelector('.master-details-management');
    assert.ok(modalActions, 'Popup view has actions container like employee popup view');
    const changePwdModalBtn = [...modalActions.querySelectorAll('button')].find(b => b.textContent.includes('Change Password'));
    assert.ok(changePwdModalBtn, 'Action button Change Password exists in popup view');
    const cancelModalBtn = [...modalActions.querySelectorAll('button')].find(b => b.textContent.includes('Cancel Request'));
    assert.ok(cancelModalBtn, 'Action button Cancel Request exists in popup view');

    const printBtn = rowModal.querySelector('.master-details-print-btn');
    assert.ok(printBtn, 'Print button exists in footer');
    const closeFooterBtn = [...rowModal.querySelectorAll('.master-details-footer button')].find(b => b.textContent.trim() === 'Close');
    assert.ok(closeFooterBtn, 'Close button exists in footer');

    // Close modal
    await act(async () => {
      closeFooterBtn.click();
    });

    // 9. Verify Active status employee check on forgot-password request
    const { default: LoginView } = await server.ssrLoadModule('/src/views/LoginView.jsx');
    apis.authApi.forgotPassword = async () => {
      const err = new Error('Contact the administrator because you are not active.');
      err.friendlyMessage = 'Contact the administrator because you are not active.';
      throw err;
    };

    await act(async () => {
      root.render(
        React.createElement(AuthProvider, null,
          React.createElement(ToastProvider, null,
            React.createElement(LoginView, null)
          )
        )
      );
    });

    const forgotLink = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Forgot Password'));
    assert.ok(forgotLink, 'Forgot password link exists');

    await act(async () => {
      forgotLink.click();
    });

    const identifierInput = host.querySelector('#forgot-password-identifier');
    assert.ok(identifierInput, 'Forgot password identifier input exists');

    await act(async () => {
      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      nativeSetter?.call(identifierInput, 'inactive.user@example.com');
      identifierInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      identifierInput.dispatchEvent(new window.Event('change', { bubbles: true }));
    });

    const submitForgotBtn = host.querySelector('button[type="submit"]');
    await act(async () => {
      submitForgotBtn.click();
    });

    const errorMsg = host.querySelector('#forgot-password-error');
    assert.ok(errorMsg, 'Error message is rendered');
    assert.ok(
      errorMsg.textContent.includes('Contact the administrator because you are not active'),
      'Shows error: "Contact the administrator because you are not active."'
    );

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
