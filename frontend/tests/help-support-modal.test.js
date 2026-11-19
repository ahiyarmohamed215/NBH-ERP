import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('SidebarProfile navigates to Help & Support page and HelpSupportView displays contact info with employee-style tabs', async () => {
  const window = new Window({ url: 'http://localhost/' });
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
  Object.assign(globalThis, {
    window,
    document: window.document,
    history: window.history,
    localStorage: window.localStorage,
    sessionStorage: window.sessionStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const currentUser = {
    id: 1,
    username: 'admin',
    fullName: 'System Super Administrator',
    email: 'admin@nbh.com',
    phone: '+94786055054',
    roles: ['ROLE_ADMIN'],
    permissions: [],
  };

  globalThis.__supportTest = {
    auth: { user: currentUser, logout: () => {} },
    toast: { addToast: () => {} },
  };

  const server = await createServer({
    plugins: [
      {
        name: 'support-test-fixtures',
        enforce: 'pre',
        transform(code, id) {
          if (id.replaceAll('\\', '/').endsWith('/context/AuthContext.jsx')) {
            return 'export const useAuth = () => globalThis.__supportTest.auth;';
          }
          if (id.replaceAll('\\', '/').endsWith('/context/ToastContext.jsx')) {
            return 'export const useToast = () => globalThis.__supportTest.toast;';
          }
        },
      },
    ],
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });

  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);

  try {
    const { default: SidebarProfile } = await server.ssrLoadModule('/src/components/SidebarProfile.jsx');
    const { default: HelpSupportView } = await server.ssrLoadModule('/src/views/HelpSupportView.jsx');
    const { userApi, supportApi } = await server.ssrLoadModule('/src/api/apiClient.js');

    userApi.getPending = async () => ({ data: { totalElements: 0 } });
    supportApi.getSupportInfo = async () => ({
      data: {
        success: true,
        data: {
          hotline: '+94 786055054',
          email: 'levosys215@gmail.com',
          website: 'www.levosys.si',
          operatingHours: 'Mon - Fri, 9:00 AM - 5:00 PM',
          technicalSupportEmail: 'admin@nbh.com',
          userAdminEmail: 'useradmin@nbh.com',
        },
      },
    });

    let navigatedView = null;
    await act(async () => {
      root.render(
        React.createElement(SidebarProfile, {
          isCollapsed: false,
          onNavigate: (view) => {
            navigatedView = view;
          },
        })
      );
    });

    // 1. Open profile menu
    await act(async () => {
      host.querySelector('[aria-label="Open profile menu"]').click();
    });

    // 2. Click "Help & Support" - should navigate to 'help-support' page without modal
    const menu = host.querySelector('.sidebar-profile-menu');
    const helpButton = [...menu.querySelectorAll('button')].find((node) =>
      node.textContent.includes('Help & Support')
    );
    assert.ok(helpButton, 'Help & Support button should be present in profile menu');
    await act(async () => {
      helpButton.click();
    });

    assert.equal(navigatedView, 'help-support', 'Clicking Help & Support must navigate to help-support page');
    assert.equal(host.querySelector('.modal-backdrop'), null, 'Should not render a modal backdrop for Help & Support');

    // 3. Render HelpSupportView page
    await act(async () => {
      root.render(React.createElement(HelpSupportView, { onNavigate: (v) => { navigatedView = v; } }));
    });

    const pageView = host.querySelector('.help-support-view');
    assert.ok(pageView, 'Help & Enterprise Support should render as a full page');
    assert.match(pageView.textContent, /Help & Enterprise Support/);

    // 4. Verify subtab navigation uses ErpTabs and ErpTab (matching employee nav underline style)
    const erpTabs = pageView.querySelector('.erp-tabs');
    assert.ok(erpTabs, 'Should use .erp-tabs container like employee nav');

    const tabButtons = [...erpTabs.querySelectorAll('.erp-tab')];
    assert.equal(tabButtons.length, 2, 'Should have exactly 2 erp-tab buttons');
    assert.match(tabButtons[0].textContent, /Support Hotline & Contacts/, 'First tab must be Support Hotline & Contacts');
    assert.match(tabButtons[1].textContent, /Keyboard Shortcuts/, 'Second tab must be Keyboard Shortcuts');

    // First tab is active by default
    assert.equal(tabButtons[0].getAttribute('data-active'), 'true', 'Support Hotline tab should be active by default');
    assert.equal(tabButtons[1].getAttribute('data-active'), 'false', 'Keyboard Shortcuts tab should be inactive by default');

    // 5. Verify contact details are displayed clearly on the page
    assert.match(pageView.textContent, /\+94 786055054/, 'Direct phone number must be visible');
    assert.match(pageView.textContent, /Mon - Fri, 9:00 AM - 5:00 PM/, 'Operating hours must be visible');
    const phoneLink = pageView.querySelector('a[href="tel:+94786055054"]');
    assert.ok(phoneLink, 'Telephone link to +94786055054 must exist');

    // 6. Verify Email
    assert.match(pageView.textContent, /levosys215@gmail\.com/, 'Support email must be levosys215@gmail.com');
    const emailLink = pageView.querySelector('a[href="mailto:levosys215@gmail.com"]');
    assert.ok(emailLink, 'Mailto link for levosys215@gmail.com must exist');

    // 7. Verify Website
    assert.match(pageView.textContent, /www\.levosys\.si/, 'Website must be www.levosys.si');
    const webLink = pageView.querySelector('a[href="https://www.levosys.si"]');
    assert.ok(webLink, 'Link to https://www.levosys.si must exist');

    // 8. Verify Technical Support and Administrator emails
    assert.match(pageView.textContent, /Technical Support Desk/);
    assert.match(pageView.textContent, /System Administrator/);
    const techSupportLink = pageView.querySelector('a[href="mailto:admin@nbh.com"]');
    assert.ok(techSupportLink, 'Technical support mailto link must exist');
    const adminLink = pageView.querySelector('a[href="mailto:useradmin@nbh.com"]');
    assert.ok(adminLink, 'Administrator mailto link must exist');

    // 9. Switch to Keyboard Shortcuts tab
    await act(async () => {
      tabButtons[1].click();
    });

    assert.equal(tabButtons[1].getAttribute('data-active'), 'true', 'Shortcuts tab should now be active');
    assert.match(pageView.textContent, /Module Quick Navigation/, 'Shortcuts module navigation should be visible');
    assert.match(pageView.textContent, /POS Terminal/, 'POS Terminal shortcut should be visible');
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor);
    else delete globalThis.navigator;
    for (const key of ['window', 'document', 'history', 'localStorage', 'sessionStorage', 'IS_REACT_ACT_ENVIRONMENT', '__supportTest']) {
      delete globalThis[key];
    }
  }
});
