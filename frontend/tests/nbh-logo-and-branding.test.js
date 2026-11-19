import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';
import fs from 'node:fs';

test('Blue-box NBH print logo renders in Login, Signup, Forgot Password, both sidebar sizes and the favicon', async () => {
  const window = new Window({ url: 'http://localhost/#view=dashboard' });
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
    sessionStorage: window.sessionStorage,
    history: window.history,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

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

    localStorage.setItem(
      'nbh_token',
      `test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.sig`
    );
    apis.authApi.getMe = async () => ({
      data: { id: 1, username: 'admin', fullName: 'Admin User', roles: ['ROLE_ADMIN'], permissions: [] },
    });

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: NbhLogo } = await server.ssrLoadModule('/src/components/NbhLogo.jsx');

    // 1. Use the same square blue NBH mark as the printing headers
    await act(async () => {
      root.render(React.createElement(NbhLogo, { size: 24 }));
    });

    const svg = host.querySelector('svg[aria-label="NBH Logo"]');
    assert.ok(svg, 'NbhLogo SVG must render with accessible aria-label="NBH Logo"');
    
    assert.equal(svg.querySelector('rect').getAttribute('fill'),'#0284c7','Same blue background as printed documents');
    assert.equal(svg.querySelector('text').textContent.trim(),'NBH');
    assert.equal(svg.querySelector('text').getAttribute('fill'),'#ffffff','White NBH lettering');
    assert.equal(svg.getAttribute('width'),svg.getAttribute('height'),'The logo stays square');
    const faviconContent=fs.readFileSync('public/favicon.svg','utf8');
    assert.ok(faviconContent.includes('fill="#0284c7"'));
    assert.ok(faviconContent.includes('fill="#ffffff"'),'Favicon has white lettering on the same blue box as the logo');
    assert.ok(faviconContent.includes('NBH'));
    assert.ok(faviconContent.includes('<path'),'Favicon letters use solid vector shapes');
    assert.ok(!faviconContent.includes('<text'),'Favicon stays clear without depending on a system font');

    // 3. Verify LoginView renders blue-box NBH logo and removed "Three-Wheel Parts"
    const { default: LoginView } = await server.ssrLoadModule('/src/views/LoginView.jsx');
    await act(async () => {
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(ToastProvider, null, React.createElement(LoginView, { onSwitchToSignup: () => {} }))
        )
      );
    });

    const loginLogo = host.querySelector('svg[aria-label="NBH Logo"]');
    assert.ok(loginLogo, 'LoginView must render blue-box NBH logo');
    assert.equal(loginLogo.getAttribute('height'),'56');
    assert.equal(document.title,'Sign In | NBH-ERP');
    await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent.trim()==='Forgot Password?').click());
    const recoveryLogo=host.querySelector('[role="dialog"] svg[aria-label="NBH Logo"]');
    assert.ok(recoveryLogo,'Forgot Password uses the same NBH logo');
    assert.equal(recoveryLogo.getAttribute('height'),'44');
    assert.equal(document.title,'Password Reset | NBH-ERP');
    assert.equal(recoveryLogo.querySelector('rect').getAttribute('fill'),'#0284c7');
    await act(async()=>host.querySelector('[role="dialog"] button[title="Close"]').click());
    assert.equal(document.title,'Sign In | NBH-ERP');
    assert.equal(host.textContent.includes('Three-Wheel Parts'), false, 'LoginView must not have Three-Wheel Parts text');

    // 4. Verify SignupView renders blue-box NBH logo and removed "Three-Wheel Parts"
    const { default: SignupView } = await server.ssrLoadModule('/src/views/SignupView.jsx');
    await act(async () => {
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(ToastProvider, null, React.createElement(SignupView, { onSwitchToLogin: () => {} }))
        )
      );
    });

    const signupLogo = host.querySelector('svg[aria-label="NBH Logo"]');
    assert.ok(signupLogo, 'SignupView must render blue-box NBH logo');
    assert.equal(signupLogo.getAttribute('height'),'56');
    assert.equal(document.title,'Create Account | NBH-ERP');
    assert.equal(host.textContent.includes('Three-Wheel Parts'), false, 'SignupView must not have Three-Wheel Parts text');

    // 5. Verify Sidebar renders blue-box NBH logo in both expanded and compact modes without "Three-Wheel Parts"
    const { default: App } = await server.ssrLoadModule('/src/App.jsx');

    await act(async () => {
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(ToastProvider, null, React.createElement(App))
        )
      );
    });

    const sidebarLogo = host.querySelector('aside.glass-sidebar svg[aria-label="NBH Logo"]');
    assert.ok(sidebarLogo, 'Sidebar must render blue-box NBH logo');
    const minimize=host.querySelector('button[title="Minimize Sidebar (Ctrl+B)"]');
    if(minimize){assert.equal(sidebarLogo.getAttribute('height'),'34');await act(async()=>minimize.click());}
    assert.equal(host.querySelector('aside.glass-sidebar svg[aria-label="NBH Logo"]').getAttribute('height'),'30');
    assert.equal(host.querySelector('aside.glass-sidebar').textContent.includes('Three-Wheel Parts'), false, 'Sidebar must not have Three-Wheel Parts text');
    assert.equal(document.title,'Dashboard | NBH-ERP');
    await act(async()=>host.querySelector('aside button[aria-label="Sales"]').click());assert.equal(document.title,'Sales Invoices | NBH-ERP');
    await act(async()=>host.querySelector('aside button[aria-label="Dashboard"]').click());assert.equal(document.title,'Dashboard | NBH-ERP');
    assert.ok(document.title.endsWith(' | NBH-ERP'),'The title uses the requested page and app-name format');
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'sessionStorage', 'history', 'IS_REACT_ACT_ENVIRONMENT']) {
      delete globalThis[key];
    }
  }
});
