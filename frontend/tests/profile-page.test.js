import test from 'node:test';
import assert from 'node:assert/strict';
import React, {act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('profile is an authenticated page with modern blue card, view/edit toggle, and uniqueness validation', async t => {
  const window = new Window({url: 'http://localhost/#view=profile'});
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {value: window.navigator, configurable: true});
  Object.assign(globalThis, {window, document: window.document, history: window.history,
    localStorage: window.localStorage, sessionStorage: window.sessionStorage, IS_REACT_ACT_ENVIRONMENT: true});
  const originalUser = {id: 42, username: 'employee', fullName: 'Example Employee', email: 'employee@example.test',
    phone: '+94771234567', employeeCode: 'EMP-0042', roles: ['ROLE_ADMIN'], permissions: []};
  const updates = [], notices = []; let logouts = 0;
  globalThis.__profileTest = {auth: {user: {...originalUser}, loading: false, logout() {logouts++;},
    updateUser: user => {updates.push(user); globalThis.__profileTest.auth.user = user;}},
    toast: {addToast: (...args) => notices.push(args)}};
  const server = await createServer({plugins: [{name: 'profile-context-fixtures', enforce: 'pre', transform(code, id) {
    if (id.replaceAll('\\', '/').endsWith('/context/AuthContext.jsx')) return 'export const useAuth = () => globalThis.__profileTest.auth;';
    if (id.replaceAll('\\', '/').endsWith('/context/ToastContext.jsx')) return 'export const useToast = () => globalThis.__profileTest.toast;';
  }}], server: {middlewareMode: true}, appType: 'custom', optimizeDeps: {noDiscovery: true, include: []}});
  const {createRoot} = await import('react-dom/client');
  const host = document.createElement('div'); document.body.append(host);
  let root = createRoot(host);
  const find = selector => document.querySelector(selector);
  async function render(Component, props = {}) {
    await act(async () => root.unmount()); root = createRoot(host);
    globalThis.__profileTest.auth.user = {...originalUser};
    await act(async () => root.render(React.createElement(Component, props)));
  }
  async function fill(id, value) {
    const input = find(`#${id}`);
    assert.ok(input, `Expected input #${id} to exist`);
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
    await act(async () => input.dispatchEvent(new window.Event('input', {bubbles: true})));
  }
  async function click(text) {
    const button = [...document.querySelectorAll('button')].find(node => node.textContent.trim() === text);
    assert.ok(button, text); await act(async () => button.click());
  }
  async function submit() {
    await act(async () => (find('.profile-password-dialog form') || find('#profile-settings-form')).dispatchEvent(new window.Event('submit', {bubbles: true, cancelable: true})));
  }
  try {
    const {default: Profile} = await server.ssrLoadModule('/src/views/ProfileView.jsx');
    const {default: Sidebar} = await server.ssrLoadModule('/src/components/SidebarProfile.jsx');
    const {authApi, userApi} = await server.ssrLoadModule('/src/api/apiClient.js');
    const {WorkspaceActivity} = await server.ssrLoadModule('/src/components/RetainedWorkspaces.jsx');
    userApi.getPending = async () => ({data: {totalElements: 0}});
    let requests = [];
    authApi.updateProfile = async data => {requests.push(data); return {data: {...originalUser, ...data, phone: data.phone ? '+94771234567' : null}};};
    authApi.changePassword = async data => {requests.push(data); return {data: null};};

    await t.test('profile menu navigates to a page and recycle icon uses the same normal icon color source', async () => {
      let destination;
      await render(Sidebar, {onNavigate: value => {destination = value;}});
      await act(async () => host.querySelector('[aria-label="Open profile menu"]').click());
      const menu = host.querySelector('.sidebar-profile-menu');
      for (const text of ['Profile Settings & Password', 'Recycle bin', 'Help & Support']) {
        const button = [...menu.querySelectorAll('button')].find(node => node.textContent.trim() === text);
        assert.ok(button?.querySelector('svg'));
        assert.equal(button.querySelector('svg').getAttribute('color'), null, 'normal icons share CSS color');
      }
      await click('Profile Settings & Password');
      assert.equal(destination, 'profile');
      assert.equal(host.querySelector('.modal-backdrop'), null);
    });

    await t.test('shows modern blue card on left and switches to editable input fields when clicking update profile', async () => {
      await render(Profile); requests = [];
      assert.equal(host.querySelector('h1').textContent, 'My profile');
      assert.ok(host.querySelector('.profile-blue-card'), 'Modern blue card present on left');
      assert.equal(host.querySelector('.profile-card-name').textContent, 'Example Employee');
      assert.equal(host.querySelector('.profile-card-handle').textContent, '@employee');

      // Before clicking update profile, user inputs are not shown in view mode
      assert.equal(host.querySelector('#profile-settings-form'), null);
      assert.ok(host.querySelector('.profile-view-panel'), 'Overview panel present in view mode');

      // Click "Update profile" to reveal input fields on right
      await click('Update profile');
      assert.ok(host.querySelector('#profile-settings-form'), 'Editor form revealed on right');
      assert.ok(host.querySelector('#profile-fullName'));
      assert.ok(host.querySelector('#profile-username'));
      assert.equal(host.querySelector('#profile-username').readOnly, true, 'Username is read-only');
      assert.ok(host.querySelector('#profile-email'));
      assert.ok(host.querySelector('#profile-phone'));
      assert.ok(host.querySelector('.profile-close-btn'), 'Close button below inputs');
      assert.ok(host.querySelector('.profile-save-btn'), 'Save button below inputs');

      // Edit fields and save
      await fill('profile-fullName', ' Updated Employee ');
      await fill('profile-phone', ' 0771234567 ');
      await submit();

      assert.equal(requests.length, 1);
      assert.deepEqual(Object.keys(requests[0]).sort(), ['email','fullName','phone','username']);
      assert.equal(requests[0].fullName, 'Updated Employee');
      assert.equal(requests[0].phone, '+94771234567');
      assert.equal(updates.at(-1).fullName, 'Updated Employee');
      assert.match(host.querySelector('[role="status"]').textContent, /updated/);
    });

    await t.test('password popup uses registration strength checks, verifies the current password and clears after save', async () => {
      await render(Profile); requests = [];
      await click('Change password');
      await fill('profile-newPassword', 'short'); await fill('profile-confirmPassword', 'different'); await submit();
      assert.ok(document.querySelector('#profile-currentPassword-error'));
      assert.ok(find('[role="dialog"]'));
      assert.match(find('.profile-password-dialog').textContent, /Password Strength/);
      assert.ok(document.querySelector('#profile-newPassword-error'));
      assert.ok(document.querySelector('#profile-confirmPassword-error')); assert.equal(requests.length, 0);
      await fill('profile-currentPassword', 'test-current-value');
      await fill('profile-newPassword', 'River#Stone2026'); await fill('profile-confirmPassword', 'River#Stone2026'); await submit();
      assert.equal(requests.length, 1);
      assert.equal(requests[0].currentPassword, 'test-current-value');
      assert.equal(requests[0].newPassword, 'River#Stone2026');
      assert.equal(requests[0].confirmPassword, 'River#Stone2026');
      assert.equal(Object.hasOwn(requests[0], 'fullName'), false);
      assert.equal(Object.hasOwn(requests[0], 'username'), false);
      assert.equal(logouts, 1);
      assert.equal(document.querySelector('#profile-newPassword'), null);
    });

    await t.test('failed updates show duplicate conflict error as label and cancel reverts changes', async () => {
      await render(Profile); const before = updates.length;
      await click('Update profile');

      // Test duplicate email error label
      authApi.updateProfile = async () => {
        const err = new Error('This email address is already registered.');
        err.response = {data: {errors: ['email: This email address is already registered.']}};
        throw err;
      };
      await fill('profile-email', 'another@example.test'); await submit();
      assert.equal(updates.length, before);
      assert.equal(host.querySelector('#profile-email').value, 'another@example.test');
      assert.match(host.querySelector('#profile-email-error').textContent, /Email already exists/);

      // Username is read-only and immutable in profile updates
      assert.equal(host.querySelector('#profile-username').readOnly, true);

      // Test duplicate phone error label
      authApi.updateProfile = async () => {
        const err = new Error('Phone number already exists');
        err.response = {data: {errors: ['phone: This phone number is already registered.']}};
        throw err;
      };
      await fill('profile-phone', '779999999'); await submit();
      assert.match(host.querySelector('#profile-phone-error').textContent, /Phone number already exists/);

      // Clicking Close button discards changes and returns to view mode
      await click('Close');
      assert.equal(host.querySelector('#profile-settings-form'), null);
      assert.ok(host.querySelector('.profile-view-panel'));
    });

    await t.test('profile contact validation and nine-digit phone follow signup formatting', async () => {
      await render(Profile); requests = [];
      await click('Update profile');

      assert.equal(host.querySelector('#profile-phone').value, '771234567');
      assert.equal(host.querySelector('#profile-phone').maxLength, 9);
      assert.equal(host.querySelector('.auth-phone-prefix').textContent, '+94');
      assert.ok(host.querySelector('input[name="username"]'));

      await fill('profile-fullName', 'Name123');
      await fill('profile-email', 'name@-example.test');
      await fill('profile-phone', '123');
      await submit();
      assert.equal(requests.length, 0);

      for (const field of ['fullName', 'email', 'phone']) {
        assert.ok(host.querySelector(`#profile-${field}-error`), `Expected error for ${field}`);
      }

      await fill('profile-phone', '771234567');
      await fill('profile-phone', '7712345678');
      assert.equal(host.querySelector('#profile-phone').value, '771234567');
    });

    await t.test('incorrect current password stays in its popup field and cancel clears sensitive input', async () => {
      await render(Profile); const before = logouts;
      authApi.changePassword = async () => {throw new Error('Current password does not match.');};
      await click('Change password'); await fill('profile-currentPassword', 'incorrect-test-value');
      await fill('profile-newPassword', 'River#Stone2026'); await fill('profile-confirmPassword', 'River#Stone2026'); await submit();
      assert.match(find('#profile-currentPassword-error').textContent, /Current password/);
      assert.equal(logouts, before);
      await click('Cancel'); assert.equal(find('.profile-password-dialog'), null);
      await click('Change password'); assert.equal(find('#profile-currentPassword').value, '');
      assert.equal(find('#profile-newPassword').value, '');
    });

    await t.test('leaving the retained page clears passwords but preserves ordinary edits', async () => {
      await render(WorkspaceActivity, {active: true, children: React.createElement(Profile)});
      await click('Update profile');
      await fill('profile-fullName', 'Draft Employee'); await click('Change password');
      await fill('profile-currentPassword', 'test-current-value');
      await act(async () => root.render(React.createElement(WorkspaceActivity, {active: false}, React.createElement(Profile))));
      await act(async () => root.render(React.createElement(WorkspaceActivity, {active: true}, React.createElement(Profile))));
      assert.equal(host.querySelector('#profile-fullName').value, 'Draft Employee');
      await click('Change password'); assert.equal(document.querySelector('#profile-currentPassword').value, '');
      assert.equal(document.querySelector('#profile-currentPassword').type, 'password');
    });

    await t.test('a late save response cannot restore a previous account after unmount', async () => {
      await render(Profile); let finish;
      authApi.updateProfile = () => new Promise(resolve => {finish = resolve;});
      const before = updates.length;
      await click('Update profile');
      await fill('profile-fullName', 'Updated Employee');
      await act(async () => host.querySelector('#profile-settings-form').dispatchEvent(new window.Event('submit', {bubbles: true, cancelable: true})));
      await act(async () => root.unmount()); root = createRoot(host);
      globalThis.__profileTest.auth.user = {...originalUser, id: 99, username: 'another'};
      await act(async () => finish({data: {...originalUser, fullName: 'Old response'}}));
      assert.equal(updates.length, before);
      assert.equal(globalThis.__profileTest.auth.user.id, 99);
    });

    await t.test('Save shortcut targets the active profile and visible modal, never a hidden retained form', async () => {
      const {default: useShortcuts} = await server.ssrLoadModule('/src/hooks/useErpShortcuts.js');
      let hiddenSaves = 0, profileSaves = 0, modalSaves = 0;
      const callbacks = {toggleFullscreen() {}, toggleSidebar() {}, openShortcutsModal() {}, closeModals() {}, navigateTo() {}, isModalOpen: false};
      function Harness() {
        useShortcuts(callbacks);
        return React.createElement(React.Fragment, null,
          React.createElement('section', {'data-workspace': 'inventory', 'data-active': 'false', hidden: true},
            React.createElement('form', {onSubmit: event => {event.preventDefault(); hiddenSaves++;}}, React.createElement('button', {type: 'submit'}, 'Hidden save'))),
          React.createElement('section', {'data-workspace': 'profile', 'data-active': 'true'},
            React.createElement('button', {type: 'submit', form: 'shortcut-profile'}, 'Save changes'),
            React.createElement('form', {id: 'shortcut-profile', onSubmit: event => {event.preventDefault(); profileSaves++;}})));
      }
      await render(Harness);
      await act(async () => window.dispatchEvent(new window.KeyboardEvent('keydown', {key: 's', ctrlKey: true, cancelable: true})));
      assert.equal(profileSaves, 1); assert.equal(hiddenSaves, 0);
      const modal = document.createElement('div'); modal.className = 'modal-backdrop';
      modal.innerHTML = '<form><button type="submit">Save modal</button></form>';
      modal.querySelector('form').addEventListener('submit', event => {event.preventDefault(); modalSaves++;}); host.append(modal);
      await act(async () => window.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'F10', cancelable: true})));
      assert.equal(modalSaves, 1); assert.equal(profileSaves, 1); assert.equal(hiddenSaves, 0);
      modal.hidden = true;
      await act(async () => window.dispatchEvent(new window.KeyboardEvent('keydown', {key: 'F10', cancelable: true})));
      assert.equal(profileSaves, 2); assert.equal(modalSaves, 1); modal.remove();
    });

    await t.test('the profile deep link works without business permissions and does not grant module access', async () => {
      const {default: App} = await server.ssrLoadModule('/src/App.jsx');
      globalThis.__profileTest.auth.user = {...originalUser, roles: ['ROLE_CUSTOM'], permissions: []};
      history.replaceState(null, '', '/#view=profile&tab=roles');
      await act(async () => root.render(React.createElement(App)));
      assert.equal(host.querySelector('h1')?.textContent, 'My profile');
      assert.ok(window.location.pathname === '/profile' || window.location.hash === '#view=profile', 'Profile route is active');
      history.replaceState(null, '', '/#view=employees');
      await act(async () => window.dispatchEvent(new window.PopStateEvent('popstate')));
      assert.equal(host.querySelector('[data-workspace="employees"]'), null);
      assert.equal(host.querySelector('h1')?.textContent, 'My profile');
      globalThis.__profileTest.auth.user = null;
      await act(async () => root.render(React.createElement(App)));
      assert.equal(host.querySelector('#profile-settings-form'), null);
      assert.ok(host.querySelector('#login-username'));
    });
    await t.test('temporary-password sign-in blocks every workspace until password change', async () => {
      authApi.changePassword = async data => {requests.push(data); return {data:null};};
      const {default: App} = await server.ssrLoadModule('/src/App.jsx');
      globalThis.__profileTest.auth.user = {...originalUser, mustChangePassword:true};
      history.replaceState(null, '', '/#view=employees');
      await act(async () => root.render(React.createElement(App)));
      assert.ok(find('.profile-password-dialog'), 'Required password popup appears before workspaces');
      assert.ok(find('#profile-password-dialog-title').textContent.includes('temporary password'));
      assert.equal(host.querySelector('.sidebar'), null);
      assert.equal(host.querySelector('[data-workspace="employees"]'), null);
      const before = logouts;
      await fill('profile-currentPassword','Temporary!93Z');
      await fill('profile-newPassword','Permanent!84Y');
      await fill('profile-confirmPassword','Permanent!84Y');
      await submit();
      assert.equal(logouts,before+1,'Saving requires a fresh sign-in with the new password');
    });
  } finally {
    await act(async () => root.unmount()); await server.close(); await window.happyDOM.close();
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor); else delete globalThis.navigator;
    for (const key of ['window','document','history','localStorage','sessionStorage','IS_REACT_ACT_ENVIRONMENT','__profileTest']) delete globalThis[key];
  }
});
