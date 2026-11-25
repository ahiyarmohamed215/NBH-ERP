import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('Password Reset features: active status check, status filter (Pending, Cancelled, Changed), DateRangePicker like GRN, Change Password button, manual password sharing, GRN popup theme', async () => {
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
        temporaryPasswordAvailable:true,
        passwordResetRequestedAt: '2026-11-17T09:00:00Z',
        passwordResetAdditionalNote: 'I cannot sign in after changing my device.',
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

    mockRequests.push({...mockRequests[0], resetHistoryId:77, resetStatus:'CANCELLED', passwordResetRequested:false, passwordResetNotes:'Reset request cancelled on 2026-11-19T10:00:00Z\nReason: Earlier duplicate'});

    let resetPasswordCalledWith = null;
    apis.userApi.resetPassword = async (id, pwd) => {
      resetPasswordCalledWith = { id, pwd };
      return { data: { success: true } };
    };

    let cancelCalledWith = null;
    apis.userApi.cancelPasswordReset = async (id, reason) => {
      cancelCalledWith = {id, reason};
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

    assert.equal(host.querySelectorAll('tbody tr').length, 4, 'Current and previous requests from the same employee are separate rows');
    assert.equal(host.querySelectorAll('[aria-label="Change password for Alice Active"]').length, 1, 'Only the new pending request can be changed');
    assert.equal(host.querySelector('.password-reset-stats-grid'), null);
    assert.equal(host.querySelector('[title="Reset all filters to default"]'), null);
    assert.equal(host.querySelector('[aria-label^="Cancel reset request"]'), null);
    assert.equal(host.querySelectorAll('button[aria-label^="Print password reset request for"]').length, 4, 'Each request has a table print icon');
    const searchContainer = host.querySelector('.employee-directory-toolbar-search-container');
    assert.ok(searchContainer.querySelector('.date-range-trigger'), 'Date range sits beside search');
    assert.ok(host.querySelector('[data-status="PENDING"]'), 'Pending uses blue pending status');
    assert.ok(host.querySelector('[data-status="CANCELLED"]'), 'Cancelled uses red status');
    assert.ok(host.querySelector('[data-status="ACTIVE"]'), 'Changed uses green status');
    assert.equal(host.querySelector('[aria-label="Change password for Bob Cancelled"]'), null, 'Cancelled requests have no change action');
    assert.equal(host.querySelector('[aria-label="Change password for Charlie Changed"]'), null, 'Changed requests have no change action');
    await act(async () => {Array.from(host.querySelectorAll('tbody tr')).find(row => row.textContent.includes('Charlie Changed')).click();});
    assert.ok(host.querySelector('.supplier-inspection').textContent.includes('I cannot sign in after changing my device.'), 'Employee additional note appears even after password change');
    assert.ok(Array.from(host.querySelectorAll('.supplier-inspection dt')).some(label => label.textContent === 'Password'), 'Password detail row stays visible for older changed requests');
    const revealCalls=[];
    apis.userApi.revealTemporaryPassword = async (id,historyId) => {revealCalls.push({id,historyId});return {data:{password:'SavedFromDatabase!93Z'}};};
    assert.equal(host.querySelector('[aria-label="Saved temporary password"]').textContent,'\u2022'.repeat(12), 'Database password starts masked without returning plaintext in list');
    await act(async () => {host.querySelector('[aria-label="Show saved password"]').click();});
    assert.deepEqual(revealCalls,[{id:203,historyId:null}], 'Eye fetches password using authorized endpoint');
    assert.equal(host.querySelector('[aria-label="Saved temporary password"]').textContent,'SavedFromDatabase!93Z');
    assert.ok(host.querySelector('.supplier-inspection').textContent.includes('Requested date'), 'Original requested date appears beside changed date');
    assert.ok(host.querySelector('.supplier-inspection').textContent.includes('Changed date'), 'Changed date appears in details');
    assert.equal(host.querySelector('.password-details-action'), null, 'Completed details have no management actions');
    await act(async () => {host.querySelector('.supplier-inspection [data-close]').click();});
    await act(async () => { host.querySelector('[aria-label="Change password for Alice Active"]').click(); });
    const modal = host.querySelector('.password-change-dialog');
    assert.ok(modal, 'Dedicated password popup opens');
    assert.equal(host.querySelector('.supplier-inspection'), null, 'Employee details popup is not opened');
    assert.equal(modal.querySelectorAll('input').length, 2, 'Password and confirmation fields appear');
    const setInput = async (id, value) => {
      await act(async () => {
        const input = modal.querySelector(id);
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
        input.dispatchEvent(new window.Event('input', {bubbles:true}));
        input.dispatchEvent(new window.Event('change', {bubbles:true}));
      });
    };
    await setInput('#reset-temporary-password', 'Temporary!99Z');
    await setInput('#reset-confirm-password', 'Different!99Z');
    await act(async () => { modal.querySelector('form').dispatchEvent(new window.Event('submit', {bubbles:true,cancelable:true})); });
    assert.equal(resetPasswordCalledWith, null, 'Mismatched passwords never reach API');
    assert.ok(modal.querySelector('[role="alert"]').textContent.includes('do not match'));
    const beforeSaveLocation = window.location.href;
    const openedWindows = [];
    window.open = (...args) => {openedWindows.push(args);return null;};
    await setInput('#reset-confirm-password', 'Temporary!99Z');
    await act(async () => { modal.querySelector('form').dispatchEvent(new window.Event('submit', {bubbles:true,cancelable:true})); });
    assert.deepEqual(resetPasswordCalledWith, {id:201,pwd:'Temporary!99Z'}, 'Matching valid passwords are saved');
    assert.equal(host.querySelector('.password-change-dialog'), null, 'Password editor closes after save');
    const savedInput = host.querySelector('[aria-label="Saved temporary password"]');
    assert.ok(savedInput, 'Saved password appears in details for manual sharing');
    assert.equal(savedInput.getAttribute('data-revealed'), 'false', 'Saved password is masked by default');
    await act(async () => {host.querySelector('[aria-label="Show saved password"]').click();});
    assert.equal(savedInput.textContent, 'Temporary!99Z', 'Eye toggle reveals saved password');
    assert.equal(window.location.href, beforeSaveLocation, 'Saving does not open an email composer');
    assert.equal(openedWindows.length, 0, 'Saving opens no external apps');
    await act(async () => {host.querySelector('.supplier-inspection [data-close]').click();});
    assert.equal(host.querySelector('[aria-label="Saved temporary password"]'), null, 'Password field disappears when details close');
    const pendingSnapshot = {...mockRequests[0]};
    Object.assign(mockRequests[0], {resetStatus:'CHANGED',passwordResetRequested:false,passwordResetRequestedAt:'2026-11-20T10:00:00Z',passwordResetNotes:'Password changed by administrator on 2026-11-21T09:00:00Z'});
    await act(async () => {host.querySelector('tbody tr').click();});
    const reopenedPassword = host.querySelector('[aria-label="Saved temporary password"]');
    assert.ok(reopenedPassword, 'Saved temporary password survives closing and reopening the same request');
    assert.equal(reopenedPassword.getAttribute('data-revealed'), 'false', 'Reopened password is hidden again');
    await act(async () => {host.querySelector('.supplier-inspection [data-close]').click();});
    // A later request from the same employee must never show the older temporary password.
    mockRequests[0].passwordResetRequestedAt = '2026-11-21T11:00:00Z';
    await act(async () => {host.querySelector('tbody tr').click();});
    assert.equal(host.querySelector('[aria-label="Saved temporary password"]'),null,'Another request cannot reveal an older temporary password');
    await act(async () => {host.querySelector('.supplier-inspection [data-close]').click();});
    Object.assign(mockRequests[0],pendingSnapshot);
    delete mockRequests[0].passwordResetRequestedAt;
    assert.equal(cancelCalledWith, null, 'No cancel request was performed');

    await act(async () => {host.querySelector('tbody tr').click();});
    const details = host.querySelector('.supplier-inspection');
    const cancelRequestButton = Array.from(details.querySelectorAll('button')).find(button => button.textContent === 'Cancel Request');
    assert.ok(cancelRequestButton, 'Cancellation is available inside details');
    await act(async () => {cancelRequestButton.click();});
    const cancellation = host.querySelector('[aria-label="Change Password reset request status"]');
    assert.ok(cancellation.classList.contains('supplier-status-dialog'), 'Cancellation uses GRN status dialog');
    const confirmCancellation = cancellation.querySelector('[aria-label="Confirm Cancellation"]');
    assert.ok(confirmCancellation.disabled, 'Cancellation requires a reason');
    await act(async () => {
      const input = cancellation.querySelector('textarea');
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(input, 'Duplicate request from employee');
      input.dispatchEvent(new window.Event('input', {bubbles:true}));
      input.dispatchEvent(new window.Event('change', {bubbles:true}));
    });
    await act(async () => {confirmCancellation.click();});
    assert.deepEqual(cancelCalledWith, {id:201,reason:'Duplicate request from employee'});
    assert.ok(host.querySelector('.supplier-inspection').textContent.includes('Duplicate request from employee'), 'Saved reason appears in details');
    const saved = {resetStatus:'CANCELLED',passwordResetNotes:'Reset request cancelled on 2026-11-21T10:00:00Z\nReason: Duplicate request from employee'};
    const {getRequestDate, getCancellationReason} = await server.ssrLoadModule('/src/views/PasswordResetRequestsView.jsx');
    assert.ok(getRequestDate(saved), 'Cancellation date still parses with saved reason');
    assert.equal(getCancellationReason(saved), 'Duplicate request from employee', 'Reason can be read after reload');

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

    apis.authApi.forgotPassword = async () => {throw new Error('Password reset already requested. Please wait for an administrator to change your password and send it to you.');};
    await act(async () => {submitForgotBtn.click();});
    assert.ok(host.textContent.includes('Password reset already requested. Please wait for an administrator to change your password and send it to you.'));
    assert.equal(host.querySelector('button[type="submit"]'), null, 'Duplicate request shows wait message instead of another submit form');
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
