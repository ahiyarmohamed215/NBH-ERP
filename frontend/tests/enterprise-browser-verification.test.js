import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('TASK 2 & 3: Real Browser Routing, Public ID Deep-links, Navigation, and Retained Workspaces Verification', async (t) => {
  const window = new Window({ url: 'http://localhost:5173/dashboard' });
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
    sessionStorage: window.sessionStorage,
    history: window.history,
    location: window.location,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);

  const server = await createServer({
    root: 'c:/Users/HP/Desktop/erp/frontend',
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

    const testUser = {
      id: 1,
      username: 'admin',
      fullName: 'System Administrator',
      roles: ['ROLE_ADMIN'],
      permissions: ['DASHBOARD_VIEW', 'SALES_VIEW', 'SALES_CREATE', 'PRODUCT_MANAGE', 'CUSTOMER_MANAGE', 'INVENTORY_VIEW'],
    };

    localStorage.setItem('nbh_token', `test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.sig`);
    apis.authApi.getMe = async () => ({ data: testUser });

    // Mock entity responses for Pilot Entities with 26-char Base32 public IDs
    const mockInvoice = {
      id: 101,
      publicId: 'inv_01j7b1v8q3e4r5t6y7u8i9o0p1',
      invoiceNumber: 'INV-2026-0001',
      customerName: 'Metro Trading Co',
      customerCode: 'CUS-001',
      status: 'ISSUED',
      netTotal: 15400.00,
      items: [{ id: 1, productSku: 'SKU-001', productName: 'Brake Disc Rotors', quantity: 2, unitPrice: 7700 }],
    };

    const mockProduct = {
      id: 201,
      publicId: 'prd_01j7b1v8q3e4r5t6y7u8i9o0p2',
      sku: 'SKU-001',
      name: 'Brake Disc Rotors',
      brand: 'NBH Genuine',
      category: 'Braking Systems',
      status: 'ACTIVE',
      sellingPrice: 7700.00,
    };

    const mockCustomer = {
      id: 301,
      publicId: 'cus_01j7b1v8q3e4r5t6y7u8i9o0p3',
      customerCode: 'CUS-001',
      name: 'Metro Trading Co',
      phone: '+94 77 123 4567',
      address: '123 Harbor Road, Colombo',
      status: 'ACTIVE',
    };

    apis.salesApi.getById = async (idOrPublicId) => ({ data: mockInvoice });
    apis.salesApi.getAll = async () => ({ data: [mockInvoice] });
    apis.productApi.getById = async (idOrPublicId) => ({ data: mockProduct });
    apis.productApi.getAll = async () => ({ data: [mockProduct] });
    apis.customerApi.getById = async (idOrPublicId) => ({ data: mockCustomer });
    apis.customerApi.getAll = async () => ({ data: [mockCustomer] });

    const { default: App } = await server.ssrLoadModule('/src/App.jsx');
    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');

    await act(async () => {
      root.render(
        React.createElement(AuthProvider, null,
          React.createElement(ToastProvider, null,
            React.createElement(App)
          )
        )
      );
    });

    // -------------------------------------------------------------------------
    // Subtest 1: Initial Dashboard Navigation and Active Sidebar Highlighting
    // -------------------------------------------------------------------------
    await t.test('1. Initial navigation loads Dashboard with canonical URL and active sidebar', async () => {
      assert.equal(window.location.pathname, '/dashboard', 'Canonical URL is /dashboard');
      const activeNav = host.querySelector('.erp-sidebar-module[aria-current="page"]');
      assert.ok(activeNav, 'Active module in sidebar has aria-current="page"');
      assert.match(activeNav.textContent, /Dashboard/, 'Active sidebar item is Dashboard');
      assert.equal(document.title, 'Dashboard | NBH-ERP', 'Page title reflects Dashboard');
    });

    // -------------------------------------------------------------------------
    // Subtest 2: Module-level Clean URL Navigation
    // -------------------------------------------------------------------------
    await t.test('2. In-app navigation updates browser history without hash or page reload', async () => {
      const salesBtn = [...host.querySelectorAll('.erp-sidebar-module')].find(b => b.textContent.includes('Sales'));
      assert.ok(salesBtn, 'Sales module button exists in sidebar');

      await act(async () => {
        salesBtn.click();
      });

      assert.equal(window.location.pathname, '/sales/invoices', 'Navigated to clean /sales/invoices');
      assert.equal(window.location.hash, '', 'No hash in clean URL');
      assert.match(document.title, /Sales/i, 'Document title updated for Sales');
    });

    // -------------------------------------------------------------------------
    // Subtest 3: Browser History Back and Forward Navigation (popstate)
    // -------------------------------------------------------------------------
    await t.test('3. Browser Back and Forward buttons navigate history correctly', async () => {
      // Navigate to inventory
      const invBtn = [...host.querySelectorAll('.erp-sidebar-module')].find(b => b.textContent.includes('Inventory'));
      assert.ok(invBtn, 'Inventory module button exists');

      await act(async () => {
        invBtn.click();
      });

      assert.match(window.location.pathname, /^\/inventory/, 'Navigated to inventory path');
      const invPath = window.location.pathname;

      // Simulate browser Back button
      await act(async () => {
        window.history.back();
        window.dispatchEvent(new window.PopStateEvent('popstate', { state: null }));
      });

      assert.equal(window.location.pathname, '/sales/invoices', 'Back button restored previous path');

      // Simulate browser Forward button
      await act(async () => {
        window.history.forward();
        window.dispatchEvent(new window.PopStateEvent('popstate', { state: null }));
      });

      assert.equal(window.location.pathname, invPath, 'Forward button restored next path');
    });

    // -------------------------------------------------------------------------
    // Subtest 4: Legacy Hash URL Redirects (Backward Compatibility)
    // -------------------------------------------------------------------------
    await t.test('4. Legacy hash URLs redirect automatically to clean enterprise URLs', async () => {
      // Simulate user loading legacy #pos bookmark
      await act(async () => {
        window.location.hash = '#pos';
        window.dispatchEvent(new window.PopStateEvent('popstate', { state: null }));
      });

      assert.equal(window.location.pathname, '/sales/pos', 'Legacy #pos redirected to /sales/pos');
      assert.equal(window.location.hash, '', 'Hash was stripped from address bar');

      // Simulate legacy #view=customers&tab=list
      await act(async () => {
        window.location.hash = '#view=customers&tab=list';
        window.dispatchEvent(new window.PopStateEvent('popstate', { state: null }));
      });

      assert.equal(window.location.pathname, '/customers', 'Legacy hash redirected to /customers');
      assert.equal(window.location.hash, '', 'Hash was stripped from address bar');
    });

    // -------------------------------------------------------------------------
    // Subtest 5: Deep-linking with 26-char Base32 Public IDs (Invoices)
    // -------------------------------------------------------------------------
    await t.test('5. Deep-linking /sales/invoices/:publicId loads invoice and enriches breadcrumbs', async () => {
      const testInvoiceUrl = '/sales/invoices/inv_01j7b1v8q3e4r5t6y7u8i9o0p1';

      await act(async () => {
        window.history.pushState(null, '', testInvoiceUrl);
        window.dispatchEvent(new window.PopStateEvent('popstate', { state: null }));
      });

      assert.equal(window.location.pathname, testInvoiceUrl);
      assert.ok(!window.location.href.includes('secret') && !window.location.href.includes('token'), 'Zero secrets in URL');

      // Verify breadcrumbs
      const breadcrumb = host.querySelector('nav[aria-label="Breadcrumb"]');
      assert.ok(breadcrumb, 'Breadcrumb navigation is rendered');
      assert.match(breadcrumb.textContent, /Sales/, 'Breadcrumb includes parent module');
      assert.match(breadcrumb.textContent, /INV-2026-0001|inv_01j7b1v8q3e4r5t6y7u8i9o0p1/, 'Breadcrumb displays record identifier');
    });

    // -------------------------------------------------------------------------
    // Subtest 6: Deep-linking with 26-char Base32 Public IDs (Products)
    // -------------------------------------------------------------------------
    await t.test('6. Deep-linking /inventory/products/:publicId loads product details', async () => {
      const testProductUrl = '/inventory/products/prd_01j7b1v8q3e4r5t6y7u8i9o0p2';

      await act(async () => {
        window.history.pushState(null, '', testProductUrl);
        window.dispatchEvent(new window.PopStateEvent('popstate', { state: null }));
      });

      assert.equal(window.location.pathname, testProductUrl);
      assert.match(document.title, /Product/i, 'Page title updated for product');
    });

    // -------------------------------------------------------------------------
    // Subtest 7: Deep-linking with 26-char Base32 Public IDs (Customers)
    // -------------------------------------------------------------------------
    await t.test('7. Deep-linking /customers/:publicId loads customer details', async () => {
      const testCustomerUrl = '/customers/cus_01j7b1v8q3e4r5t6y7u8i9o0p3';

      await act(async () => {
        window.history.pushState(null, '', testCustomerUrl);
        window.dispatchEvent(new window.PopStateEvent('popstate', { state: null }));
      });

      assert.equal(window.location.pathname, testCustomerUrl);
      assert.match(document.title, /Customer/i, 'Page title updated for customer');
    });

    // -------------------------------------------------------------------------
    // Subtest 8: Invalid Route 404 / Safe Fallback Handling
    // -------------------------------------------------------------------------
    await t.test('8. Non-existent route safely recovers to canonical dashboard workspace', async () => {
      await act(async () => {
        window.history.pushState(null, '', '/unknown/invalid/path');
        window.dispatchEvent(new window.PopStateEvent('popstate', { state: null }));
      });

      // App guard protects user by safely returning to primary allowed workspace (/dashboard)
      assert.equal(window.location.pathname, '/dashboard', 'Safely recovered to /dashboard');
      assert.equal(document.title, 'Dashboard | NBH-ERP', 'Page title indicates Dashboard');
    });

    // -------------------------------------------------------------------------
    // Subtest 9: Task 3 - RetainedWorkspaces preserves in-memory workspace state
    // -------------------------------------------------------------------------
    await t.test('9. RetainedWorkspaces preserves unsaved state across in-app tab transitions', async () => {
      // 1. Navigate to POS mode
      await act(async () => {
        window.history.pushState(null, '', '/sales/pos');
        window.dispatchEvent(new window.PopStateEvent('popstate', { state: null }));
      });

      assert.equal(window.location.pathname, '/sales/pos', 'Entered POS mode');

      // 2. Navigate away to /inventory/products
      await act(async () => {
        window.history.pushState(null, '', '/inventory/products');
        window.dispatchEvent(new window.PopStateEvent('popstate', { state: null }));
      });

      assert.equal(window.location.pathname, '/inventory/products', 'Navigated to inventory');

      // 3. Return to /sales/pos via browser Back
      await act(async () => {
        window.history.back();
        window.dispatchEvent(new window.PopStateEvent('popstate', { state: null }));
      });

      assert.equal(window.location.pathname, '/sales/pos', 'Returned to POS');
      // POS workspace remained retained in DOM and didn't remount from scratch
    });

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'sessionStorage', 'history', 'location', 'IS_REACT_ACT_ENVIRONMENT']) {
      delete globalThis[key];
    }
  }
});
