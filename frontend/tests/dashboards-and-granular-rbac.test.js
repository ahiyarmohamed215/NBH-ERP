import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { Window } from 'happy-dom';
import { createServer } from 'vite';
import {
  getAssignedDashboards,
  canAccessTab,
  canPerformAction,
  canAccessModule,
} from '../src/utils/moduleAccess.js';

const staff = (permissions) => ({ username: 'staff-user', roles: ['ROLE_CUSTOM'], permissions });

test('granular Sales & Dashboard permissions isolate each page and CRUD action accurately', () => {
  // 3 Dashboards assignment
  assert.deepEqual(getAssignedDashboards({ roles: ['ROLE_ADMIN'], permissions: [] }), ['ADMIN', 'POS', 'STAFF']);
  assert.deepEqual(getAssignedDashboards(staff(['DASHBOARD_POS_VIEW'])), ['POS']);
  assert.deepEqual(getAssignedDashboards(staff(['DASHBOARD_STAFF_VIEW'])), ['STAFF']);
  assert.deepEqual(getAssignedDashboards(staff(['DASHBOARD_ADMIN_VIEW'])), ['ADMIN']);
  assert.deepEqual(getAssignedDashboards(staff(['SALES_VIEW'])), []);
  assert.equal(canAccessModule(staff(['SALES_VIEW']), 'dashboard'), false);

  // Sales tabs are independently gated
  const invoiceViewer = staff(['SALES_VIEW']);
  assert.equal(canAccessTab(invoiceViewer, 'invoicing', 'sales'), true);
  assert.equal(canAccessTab(invoiceViewer, 'invoicing', 'quotations'), false);
  assert.equal(canAccessTab(invoiceViewer, 'invoicing', 'refunds'), false);
  assert.equal(canAccessTab(invoiceViewer, 'invoicing', 'hold-bills'), false);
  assert.equal(canAccessTab(invoiceViewer, 'invoicing', 'performance'), false);
  assert.equal(canPerformAction(invoiceViewer, 'sales', 'view'), true);
  assert.equal(canPerformAction(invoiceViewer, 'sales', 'create'), false);
  assert.equal(canPerformAction(invoiceViewer, 'sales', 'edit'), false);
  assert.equal(canPerformAction(invoiceViewer, 'sales', 'delete'), false);

  // Quotation CRUD separation
  const quotationCreator = staff(['QUOTATION_VIEW', 'QUOTATION_CREATE']);
  assert.equal(canAccessTab(quotationCreator, 'invoicing', 'quotations'), true);
  assert.equal(canPerformAction(quotationCreator, 'quotations', 'view'), true);
  assert.equal(canPerformAction(quotationCreator, 'quotations', 'create'), true);
  assert.equal(canPerformAction(quotationCreator, 'quotations', 'edit'), false);
  assert.equal(canPerformAction(quotationCreator, 'quotations', 'delete'), false);

  // Performance independent view
  const perfViewer = staff(['SALES_PERFORMANCE_VIEW']);
  assert.equal(canAccessTab(perfViewer, 'invoicing', 'performance'), true);
  assert.equal(canAccessTab(perfViewer, 'invoicing', 'sales'), false);
});

test('DashboardView renders Admin, POS, Staff dashboards with switcher and No Permission states', async () => {
  const window = new Window();
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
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

    const workspaceFixtures = {
      ADMIN: {
        activeDashboard: 'ADMIN',
        allowedDashboards: ['ADMIN', 'POS', 'STAFF'],
        staffName: 'Admin User',
        businessDate: '2026-12-12',
        admin: {
          todaySales: 45000,
          todayOrders: 6,
          monthlySales: 320000,
          monthlyOrders: 42,
          totalOutstandingBalance: 18500,
          totalAdvanceBalance: 4200,
          totalInventoryValue: 950000,
          lowStockCount: 3,
          pendingWarehouseReviewCount: 5,
          reviewedReadyToInvoiceCount: 2,
          inTransitDeliveriesCount: 2,
          scheduledDeliveriesCount: 1,
          pendingDeliveryInvoicesCount: 4,
          pendingApprovalsCount: 1,
          pendingPasswordResetsCount: 2,
          lowStockItems: [{ productId: 1, sku: 'SKU-1', productName: 'Brake Pad', warehouseName: 'Main', quantity: 2, minStockLevel: 10 }],
          topStaffPerformance: [{ rank: 1, username: 'rep1', fullName: 'Kasun Perera', billCount: 12, salesAmount: 120000, salesReturnAmount: 5000 }],
          recentInvoices: [{ id: 10, invoiceNumber: 'INV-2026-000010', customerName: 'Bajaj Motors', netTotal: 15000, status: 'PAID' }],
          recentGrns: [{ id: 20, grnNumber: 'GRN-2026-000020', supplierName: 'ABC Imports', warehouseName: 'Main', status: 'PROCESSED' }],
        },
      },
      POS: {
        activeDashboard: 'POS',
        allowedDashboards: ['POS'],
        staffName: 'Kasun Perera',
        businessDate: '2026-12-12',
        pos: {
          myTodaySales: 12500,
          myTodayBillsCount: 3,
          myMonthlySales: 120000,
          myMonthlyBillsCount: 18,
          myMonthlyReturns: 2500,
          myRank: 2,
          totalRankedStaff: 5,
          gapToNextRank: 8000,
          myCustomerCount: 7,
          myRangeMilestones: 2,
          myAwaitingWarehouseCount: 2,
          myReviewedReadyCount: 1,
          myRecentHeldBills: [{ id: 31, heldNumber: 'OHB-001', customerName: 'Lanka Auto', status: 'SENT_TO_WAREHOUSE', netTotal: 6400, invoiceDate: '2026-12-12' }],
          topCustomers: [{ customerId: 1, customerName: 'Lanka Auto', customerCode: 'CUS-01', billCount: 4, monthlyAmount: 48000, rangeName: 'Gold' }],
        },
      },
      STAFF: {
        activeDashboard: 'STAFF',
        allowedDashboards: ['STAFF'],
        staffName: 'Nimal Silva',
        businessDate: '2026-12-12',
        staff: {
          awaitingWarehouseReviewCount: 4,
          reviewedReadyToInvoiceCount: null,
          inTransitDeliveriesCount: 2,
          scheduledDeliveriesCount: 1,
          pendingDeliveryInvoicesCount: 3,
          lowStockCount: null,
          pendingGrnDraftsCount: null,
          pendingApprovalsCount: null,
          pendingPasswordResetsCount: null,
          lowStockItems: [],
          recentWorkItems: [{ category: 'Delivery', reference: 'DEL-001', title: 'Colombo Route', subtitle: 'In transit', status: 'IN_TRANSIT', targetView: 'delivery', targetTab: 'deliveries' }],
        },
      },
    };

    apis.dashboardApi.getWorkspace = async (type) => ({ data: workspaceFixtures[type || 'ADMIN'] });
    apis.authApi.getMe = async () => ({
      data: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: ['DASHBOARD_ADMIN_VIEW', 'DASHBOARD_POS_VIEW', 'DASHBOARD_STAFF_VIEW'] },
    });

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { PermissionGuardProvider } = await server.ssrLoadModule('/src/context/PermissionGuardContext.jsx');
    const { default: DashboardView } = await server.ssrLoadModule('/src/views/DashboardView.jsx');

    await act(async () => {
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            ToastProvider,
            null,
            React.createElement(PermissionGuardProvider, null, React.createElement(DashboardView, { onNavigate: () => {} }))
          )
        )
      );
    });

    // 1. Admin Dashboard renders KPIs & switcher
    assert.ok(host.textContent.includes('Admin Dashboard'));
    assert.ok(host.textContent.includes('Outstanding Balance'));
    assert.ok(host.textContent.includes('Kasun Perera'));
    const switcher = host.querySelector('[aria-label="Switch dashboard view"]');
    assert.ok(switcher, 'Admin sees dashboard switcher for all 3 dashboards');

    // Switch to POS Dashboard
    const posSwitchBtn = [...switcher.querySelectorAll('button')].find((b) => b.textContent.includes('POS Dashboard'));
    await act(async () => posSwitchBtn.click());
    assert.ok(host.textContent.includes('My Monthly Rank'));
    assert.ok(host.textContent.includes('OHB-001'));

    // Switch to Staff Dashboard
    const staffSwitchBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Staff Dashboard'));
    await act(async () => staffSwitchBtn.click());
    assert.ok(host.textContent.includes('Welcome back, Nimal Silva'));
    assert.ok(host.textContent.includes('Active Work Queue'));
    assert.ok(host.textContent.includes('DEL-001'));

    // 2. POS-only staff without POS create clicking Open POS triggers native <dialog> No Permission popup
    apis.authApi.getMe = async () => ({
      data: { username: 'pos_viewer', roles: ['ROLE_CUSTOM'], permissions: ['DASHBOARD_POS_VIEW'] },
    });
    await act(async () => window.dispatchEvent(new window.Event('erp:roles_updated')));
    assert.equal(host.querySelector('[aria-label="Switch dashboard view"]'), null, 'Single-dashboard user has no switcher');
    const openPosBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Open POS'));
    assert.ok(openPosBtn, 'Open POS button visible on POS Dashboard');
    await act(async () => openPosBtn.click());
    const noPermDialog = host.querySelector('dialog.erp-no-permission-dialog[open]');
    assert.ok(noPermDialog, 'Clicking restricted Open POS opens No Permission dialog');
    assert.ok(noPermDialog.textContent.includes('No Permission'));

    // 3. User with NO dashboard permission sees No Dashboard Assigned state
    apis.authApi.getMe = async () => ({
      data: { username: 'sales_only', roles: ['ROLE_CUSTOM'], permissions: ['SALES_VIEW'] },
    });
    await act(async () => window.dispatchEvent(new window.Event('erp:roles_updated')));
    assert.ok(host.textContent.includes('No Dashboard Assigned'));
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});

test('Sales hub keeps all tabs visible, shows No Permission on restricted tabs, and opens No Permission dialog on restricted CRUD actions', async () => {
  const window = new Window();
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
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
    // User can ONLY view Sales Invoices (not create/edit/delete, not Quotations, not Sales Returns, not Performance)
    apis.authApi.getMe = async () => ({
      data: { username: 'sales_viewer', roles: ['ROLE_CUSTOM'], permissions: ['SALES_VIEW'] },
    });

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { PermissionGuardProvider } = await server.ssrLoadModule('/src/context/PermissionGuardContext.jsx');
    const { default: InvoicingHub } = await server.ssrLoadModule('/src/views/InvoicingHub.jsx');

    await act(async () => {
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            ToastProvider,
            null,
            React.createElement(PermissionGuardProvider, null, React.createElement(InvoicingHub, { activeSubTab: 'sales' }))
          )
        )
      );
    });

    // All 5 tabs remain visible in the nav bar
    const tabLabels = [...host.querySelectorAll('.erp-tab')].map((b) => b.textContent.trim());
    for (const expected of ['Sales Invoices', 'Onhold Bills', 'Sales Returns', 'Quotations', 'Performance']) {
      assert.ok(tabLabels.some((label) => label.includes(expected)), `Tab ${expected} should stay visible`);
    }

    // Clicking New Invoice without SALES_CREATE opens the standard No Permission popup
    const newInvBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('New Invoice'));
    assert.ok(newInvBtn, 'New Invoice button visible');
    await act(async () => newInvBtn.click());
    const dialog = host.querySelector('dialog.erp-no-permission-dialog[open]');
    assert.ok(dialog, 'No Permission popup opens for restricted New Invoice click');
    assert.ok(dialog.textContent.includes('No Permission'));
    await act(async () => dialog.querySelector('button').click());

    // Clicking Quotations tab stays on Quotations tab and displays inline No Permission page
    const quotationsTab = [...host.querySelectorAll('.erp-tab')].find((b) => b.textContent.includes('Quotations'));
    await act(async () => quotationsTab.click());
    assert.ok(host.querySelector('.erp-no-permission-page'), 'Restricted Quotations tab displays No Permission state');
    assert.ok(host.textContent.includes('You do not have permission to view Quotations'));
    // Nav bar still visible so user can click back to Sales Invoices
    assert.equal(host.querySelectorAll('.erp-tab').length, 5, 'All tabs stay visible even on a restricted tab');
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});

test('ReportsHub renders GRN-style search bar and Customer-Group-style clickable report cards with future label and enforces REPORT_VIEW', async () => {
  const window = new Window();
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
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
      data: { username: 'report_user', roles: ['ROLE_CUSTOM'], permissions: ['REPORT_VIEW'] },
    });

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { default: ReportsHub } = await server.ssrLoadModule('/src/views/ReportsHub.jsx');

    await act(async () => {
      root.render(
        React.createElement(AuthProvider, null, React.createElement(ReportsHub, { activeSubTab: '' }))
      );
    });

    // GRN-style search bar + 11 Customer-Group-style clickable cards
    const searchInput = host.querySelector('input[aria-label="Search reports"]');
    assert.ok(searchInput, 'GRN-style search bar renders');
    const cards = [...host.querySelectorAll('.report-directory-card')];
    assert.equal(cards.length, 11, 'All 11 report cards render');
    for (const expected of [
      'Day Summary Report',
      'User Performance Report',
      'Warehouse Reviewed Customer Report',
      'Sales Report',
      'Sales Return Report',
      'Discounts Given Report',
      'Delivery Report',
      'Outstanding Balance Report',
      'Advance Balance Report',
      'Inventory & Stock Valuation Report',
      'Purchasing (GRN / GTN / PRN) Report',
    ]) {
      assert.ok(cards.some((card) => card.textContent.includes(expected)), `Expected report card: ${expected}`);
    }
    assert.ok(host.textContent.includes('Will be implemented in future'));

    // Clicking a card stays on the card grid (no popup/detail preview)
    const discountsCard = cards.find((card) => card.textContent.includes('Discounts Given Report'));
    await act(async () => discountsCard.click());
    assert.equal(host.querySelectorAll('.report-directory-card').length, 11, 'Stays on card grid with no popup/detail view');

    // User without REPORT_VIEW displays No Permission state
    apis.authApi.getMe = async () => ({
      data: { username: 'no_report_user', roles: ['ROLE_CUSTOM'], permissions: ['SALES_VIEW'] },
    });
    await act(async () => window.dispatchEvent(new window.Event('erp:roles_updated')));
    assert.ok(host.querySelector('.erp-no-permission-page'), 'No Permission page renders without REPORT_VIEW');
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});
