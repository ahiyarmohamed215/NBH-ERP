import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';

test('CustomerMonthlyRangeHub and customerMonthlyRangeApi test suite', async () => {
  const server = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });

  try {
    const { customerMonthlyRangeApi } = await server.ssrLoadModule('/src/api/apiClient.js');
    const { default: CustomerMonthlyRangeHub } = await server.ssrLoadModule('/src/views/CustomerMonthlyRangeHub.jsx');
    const { default: CustomersHub } = await server.ssrLoadModule('/src/views/CustomersHub.jsx');
    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');

    // 1. Check all API methods are properly exported
    assert.ok(customerMonthlyRangeApi, 'customerMonthlyRangeApi should be exported');
    assert.equal(typeof customerMonthlyRangeApi.getAllRanges, 'function');
    assert.equal(typeof customerMonthlyRangeApi.createRange, 'function');
    assert.equal(typeof customerMonthlyRangeApi.updateRange, 'function');
    assert.equal(typeof customerMonthlyRangeApi.toggleStatus, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getAuditTrail, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getCustomerProgress, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getCustomerHistory, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getMyTargets, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getNearTargets, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getManagerDashboard, 'function');
    assert.equal(typeof customerMonthlyRangeApi.getStaffPerformance, 'function');
    assert.equal(typeof customerMonthlyRangeApi.assignStaff, 'function');
    assert.equal(typeof customerMonthlyRangeApi.syncMonth, 'function');

    // 2. Render CustomerMonthlyRangeHub directly — header & retired sections removed, Customer List toolbar present
    const hubHtml = renderToString(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ToastProvider,
          null,
          React.createElement(CustomerMonthlyRangeHub, {
            customers: [{ id: 1, name: 'Kamal Perera', customerCode: 'CUST-001' }],
            salesmen: [{ id: 10, username: 'saman', fullName: 'Saman Silva' }],
            canEdit: true,
          })
        )
      )
    );

    assert.equal(hubHtml.includes('Calculation Period'), false, 'Calculation Period banner should be removed');
    assert.equal(hubHtml.includes('RANGE &amp; TARGETS'), false, 'RANGE & TARGETS badge strip should be removed');
    assert.equal(hubHtml.includes('Spend milestones'), false, 'Spend milestones strip should be removed');
    assert.equal(hubHtml.includes('Auto-syncs POS'), false, 'Auto-syncs POS indicator should be removed');
    assert.equal(hubHtml.includes('Qualifying Sales'), false, 'Top KPI card should be removed');
    assert.equal(hubHtml.includes('Staff Performance'), false, 'Staff Performance section should be removed');
    assert.equal(hubHtml.includes('Promotional Targets'), false, 'Promotional Targets section should be removed');
    assert.ok(hubHtml.includes('employee-directory-toolbar'), 'Customer Range uses Customer List-style EmployeeDirectoryToolbar');
    assert.ok(hubHtml.includes('Customer range date range'), 'Toolbar includes DateRangePicker');
    assert.ok(hubHtml.includes('All Statuses'), 'Toolbar includes Status filter defaulting to All Statuses');
    assert.ok(hubHtml.includes('Print Customer Range Report (A4)'), 'Toolbar includes Print action icon');

    // 3. Render Range Tiers view directly and verify Range Tiers toolbar
    const tiersHtml = renderToString(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ToastProvider,
          null,
          React.createElement(CustomerMonthlyRangeHub, {
            customers: [{ id: 1, name: 'Kamal Perera', customerCode: 'CUST-001' }],
            salesmen: [{ id: 10, username: 'saman', fullName: 'Saman Silva' }],
            canEdit: true,
            activeView: 'setup',
          })
        )
      )
    );

    assert.ok(tiersHtml.includes('range-tiers-toolbar'), 'Range Tiers renders shared Customer List-style toolbar');
    assert.ok(tiersHtml.includes('New Range Tier'), 'Range Tiers shows New Range Tier button when editable');
    assert.ok(tiersHtml.includes('Range tier date range'), 'Range Tiers toolbar includes Date Range');
    assert.ok(tiersHtml.includes('Print Range Tiers Report (A4)'), 'Range Tiers toolbar includes Print action icon');

    // 4. Render through CustomersHub
    const customersHubHtml = renderToString(
      React.createElement(
        AuthProvider,
        null,
        React.createElement(
          ToastProvider,
          null,
          React.createElement(CustomersHub, { activeSubTab: 'targets' })
        )
      )
    );

    assert.ok(customersHubHtml.includes('Customer Management'), 'CustomersHub should render');
  } finally {
    await server.close();
  }
});
