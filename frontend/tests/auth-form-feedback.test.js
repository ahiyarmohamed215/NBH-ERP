import test from 'node:test';
import assert from 'node:assert/strict';
import React, {act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('authentication forms show accessible text feedback without changing field colors', async t => {
  const window = new Window();
  Object.assign(globalThis, {window, document: window.document, sessionStorage: window.sessionStorage,
    localStorage: window.localStorage, IS_REACT_ACT_ENVIRONMENT: true});
  let loginCalls = 0, signupCalls = 0;
  globalThis.__authFormTest = {
    auth: {login: async () => { loginCalls++; throw {response: {status: 401}}; }},
    toast: {addToast: () => {}},
  };
  const server = await createServer({
    plugins: [{name: 'auth-form-context-fixtures', enforce: 'pre', transform(code, id) {
      if (id.replaceAll('\\', '/').endsWith('/context/AuthContext.jsx'))
        return 'export const useAuth = () => globalThis.__authFormTest.auth;';
      if (id.replaceAll('\\', '/').endsWith('/context/ToastContext.jsx'))
        return 'export const useToast = () => globalThis.__authFormTest.toast;';
    }}],
    server: {middlewareMode: true}, appType: 'custom', optimizeDeps: {noDiscovery: true, include: []},
  });
  const {createRoot} = await import('react-dom/client');
  const host = document.createElement('div'); document.body.append(host);
  let root;
  async function render(Component) {
    if (root) await act(async () => root.unmount());
    root = createRoot(host);
    await act(async () => root.render(React.createElement(Component, {onSwitchToLogin() {}, onSwitchToSignup() {}})));
  }
  async function fill(id, value) {
    const input = host.querySelector(`#${id}`);
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
    await act(async () => input.dispatchEvent(new window.Event('input', {bubbles: true})));
  }
  async function submit() {
    await act(async () => host.querySelector('form').dispatchEvent(new window.Event('submit', {bubbles: true, cancelable: true})));
  }
  function checkFeedback(id) {
    const input = host.querySelector(`#${id}`);
    const message = host.querySelector(`#${input.getAttribute('aria-describedby')}`);
    assert.ok(message?.textContent, `${id} has linked explanatory text`);
    assert.equal(message.getAttribute('role'), 'alert');
    assert.ok(input.compareDocumentPosition(message) & window.Node.DOCUMENT_POSITION_FOLLOWING, 'message follows its field');
    assert.equal(input.style.borderColor, '');
    assert.equal(input.style.backgroundColor, '');
    assert.equal(host.querySelector(`label[for="${id}"]`).style.color, '#475569');
  }
  try {
    const {default: Login} = await server.ssrLoadModule('/src/views/LoginView.jsx');
    const {default: Signup} = await server.ssrLoadModule('/src/views/SignupView.jsx');
    const {authApi} = await server.ssrLoadModule('/src/api/apiClient.js');
    authApi.signup = async () => {signupCalls++; return {data: {}};};
    await t.test('expired sessions show one clear sign-in notice and consume the stored notice', async () => {
      sessionStorage.setItem('nbh_session_expired', 'Old detailed timeout message');
      await render(Login);
      assert.equal(host.querySelector('[role="status"]').textContent.trim(), 'Your session has expired. Please sign in again.');
      assert.equal(sessionStorage.getItem('nbh_session_expired'), null);
    });
    await t.test('required login errors stay below the fields and do not call authentication', async () => {
      await render(Login); await submit();
      checkFeedback('login-username'); checkFeedback('login-password');
      assert.equal(loginCalls, 0);
      assert.equal(host.querySelector('[role="status"]'), null);
    });
    await t.test('a rejected login retains a generic credential error and clears on editing', async () => {
      await render(Login);
      await fill('login-username', 'employee'); await fill('login-password', 'invalid-test-value'); await submit();
      assert.equal(loginCalls, 1);
      checkFeedback('login-password');
      assert.equal(host.querySelector('#login-password-error').textContent, 'Username or password is incorrect. Please try again.');
      await fill('login-password', 'edited-test-value');
      assert.equal(host.querySelector('#login-password-error'), null);
    });
    await t.test('throttling and service errors keep their recovery messages without a false expiry notice', async () => {
      const notices = [];
      globalThis.__authFormTest.toast.addToast = message => notices.push(message);
      for (const status of [429, 503]) {
        globalThis.__authFormTest.auth.login = async () => {throw {response: {status}};};
        await render(Login);
        await fill('login-username', 'employee'); await fill('login-password', 'invalid-test-value'); await submit();
        assert.equal(host.querySelector('#login-password-error'), null);
        assert.equal(host.querySelector('[role="status"]'), null);
      }
      assert.deepEqual(notices, [
        'Too many sign-in attempts. Please wait a minute and try again.',
        'Unable to sign in right now. Please try again later.',
      ]);
    });
    await t.test('signup preserves all required validation and links errors below every field', async () => {
      await render(Signup); await submit();
      assert.doesNotMatch(host.textContent, /Forgotten your username|contact your administrator/i);
      for (const field of ['username', 'fullName', 'email', 'phone', 'password', 'confirmPassword']) checkFeedback(`signup-${field}`);
      assert.equal(signupCalls, 0);
      await fill('signup-username', 'employee');
      assert.equal(host.querySelector('#signup-username-error'), null);
    });
    await t.test('valid registration still submits for approval and server field errors remain linked', async () => {
      const fields = {username: 'employee', fullName: 'Example Employee', email: 'example@example.test',
        phone: '0771234567', password: 'River#Stone2026', confirmPassword: 'River#Stone2026'};
      async function completeForm() {
        await render(Signup);
        for (const [key, value] of Object.entries(fields)) await fill(`signup-${key}`, value);
      }
      let payload;
      authApi.signup = async data => {signupCalls++; payload = data; throw new Error('Username is already registered.');};
      await completeForm(); await submit();
      checkFeedback('signup-username');
      assert.match(host.querySelector('#signup-username-error').textContent, /already registered/);
      authApi.signup = async data => {signupCalls++; payload = data; return {data: {}};};
      await completeForm(); await submit();
      assert.equal(signupCalls, 2);
      assert.deepEqual(payload, {...fields, phone: '+94771234567'});
      assert.match(host.textContent, /Registration Submitted!/);
    });
    await t.test('email and phone conflicts appear together below their fields without coloring controls', async () => {
      await render(Signup);
      const fields = {username: 'employee', fullName: 'Example Employee', email: 'EXAMPLE@example.test',
        phone: '+94 77 123 4567', password: 'River#Stone2026', confirmPassword: 'River#Stone2026'};
      for (const [key, value] of Object.entries(fields)) await fill(`signup-${key}`, value);
      assert.equal(host.querySelector('.auth-phone-prefix').textContent, '+94');
      assert.equal(host.querySelector('#signup-phone').value, '771234567');
      let payload;
      authApi.signup = async data => {payload = data; throw {message: 'Please review registration details.', fieldErrors: [
        'email: This email address is already registered.', 'phone: This phone number is already registered.',
      ]};};
      await submit();
      assert.equal(payload.email, 'example@example.test');
      assert.equal(payload.phone, '+94771234567');
      checkFeedback('signup-email'); checkFeedback('signup-phone');
      assert.match(host.querySelector('#signup-email-error').textContent, /Email already exists/);
      assert.match(host.querySelector('#signup-phone-error').textContent, /Phone number already exists/);
    });
    await t.test('phone entry caps at nine digits and handles complete formatted pastes safely', async () => {
      await render(Signup);
      const input = host.querySelector('#signup-phone');
      assert.equal(input.maxLength, 9);
      assert.equal(input.inputMode, 'numeric');
      await fill('signup-phone', '771234567'); await fill('signup-phone', '7712345678');
      assert.equal(input.value, '771234567');
      async function paste(value) {
        const event = new window.Event('paste', {bubbles: true, cancelable: true});
        Object.defineProperty(event, 'clipboardData', {value: {getData: () => value}});
        await act(async () => input.dispatchEvent(event));
        assert.equal(event.defaultPrevented, true);
      }
      await paste('+94 77 765 4321');
      assert.equal(input.value, '777654321');
      await paste('+94 77 765 43210');
      assert.equal(input.value, '777654321', 'overflow must not turn a pasted number into a different valid number');
      assert.match(host.querySelector('#signup-phone-error').textContent, /9 digits/);
      await paste('0771234567');
      assert.equal(input.value, '771234567');
      assert.equal(host.querySelector('#signup-phone-error'), null);
    });
    await t.test('password recovery requires a registered identifier and guides employees who forgot both', async () => {
      const requests = [];
      authApi.forgotPassword = async data => {requests.push(data); throw new Error('No registered account found matching the identifier.');};
      await render(Login);
      await act(async () => [...host.querySelectorAll('button')].find(button => button.textContent.includes('Forgot Password?')).click());
      const dialog = host.querySelector('main.auth-recovery-page');
      assert.ok(dialog);
      assert.equal(host.querySelector('[role="dialog"]'),null);
      assert.equal(host.querySelector('#login-username'),null);
      await act(async()=>host.querySelector('.auth-page').click());
      assert.ok(host.querySelector('#forgot-password-identifier'),'Outside clicks keep recovery open');
      const guidance = dialog.querySelector('#forgot-password-help');
      assert.equal(guidance.getAttribute('role'), 'status');
      assert.equal(guidance.className, 'auth-recovery-status');
      assert.equal(guidance.querySelector('strong').textContent, 'Forgotten your account details?');
      assert.equal(dialog.querySelector('.auth-recovery-card').style.boxShadow, 'none');
      const note = dialog.querySelector('#forgot-password-note');
      assert.equal(note.style.resize, 'none');
      assert.equal(note.maxLength, 200);
      assert.match(dialog.textContent, /If you have forgotten both, contact your administrator/);
      async function request() {
        await act(async () => dialog.querySelector('form').dispatchEvent(new window.Event('submit', {bubbles: true, cancelable: true})));
      }
      await request();
      assert.match(dialog.querySelector('#forgot-password-error').textContent, /Enter your registered/);
      await fill('forgot-password-identifier', 'wrong@'); await request();
      assert.match(dialog.querySelector('#forgot-password-error').textContent, /valid email/);
      await fill('forgot-password-identifier', 'bad user'); await request();
      assert.equal(requests.length, 0);
      await fill('forgot-password-identifier', ' employee '); await request();
      assert.equal(requests.length, 1);
      assert.equal(requests[0].usernameOrEmail, 'employee');
      assert.match(dialog.querySelector('#forgot-password-error').textContent, /Check your registered username or email/);
      assert.equal(dialog.querySelector('#forgot-password-identifier').style.borderColor, '');
      authApi.forgotPassword = async data => {requests.push(data); return {data: {message: 'Request received by your administrator.'}};};
      await fill('forgot-password-identifier', ' employee@example.test '); await request();
      assert.equal(requests[1].usernameOrEmail, 'employee@example.test');
      assert.match(dialog.textContent, /Request received by your administrator/);
      await act(async()=>[...dialog.querySelectorAll('button')].find(button=>button.textContent.includes('Back to sign in')).click());
      assert.ok(host.querySelector('#login-username'));
      assert.equal(host.querySelector('main.auth-recovery-page'),null);
    });
  } finally {
    if (root) await act(async () => root.unmount());
    await server.close(); await window.happyDOM.close();
    for (const key of ['window','document','localStorage','sessionStorage','IS_REACT_ACT_ENVIRONMENT','__authFormTest']) delete globalThis[key];
  }
});
