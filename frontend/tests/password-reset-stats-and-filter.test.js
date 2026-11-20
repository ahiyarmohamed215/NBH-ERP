import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { Window } from 'happy-dom';
import { createServer } from 'vite';

test('Password reset requests view displays stats cards and filter beside search bar', async () => {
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
    const { default: PasswordResetRequestsView } = await server.ssrLoadModule('/src/views/PasswordResetRequestsView.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');

    const now = new Date();
    const todayIso = now.toISOString();
    const twoDaysAgoIso = new Date(Date.now() - 48 * 3600 * 1000).toISOString();

    const sampleRequests = [
      {
        id: 1,
        fullName: 'John Doe',
        username: 'johndoe',
        email: 'john@example.com',
        employeeCode: 'EMP-001',
        passwordResetNotes: `Reset requested by user on ${todayIso}`,
        isActive: true,
      },
      {
        id: 2,
        fullName: 'Jane Smith',
        username: 'janesmith',
        email: 'jane@example.com',
        employeeCode: 'EMP-002',
        passwordResetNotes: `Reset requested by user on ${twoDaysAgoIso}`,
        isActive: true,
      },
      {
        id: 3,
        fullName: 'Bob Discharged',
        username: 'bobd',
        email: 'bob@example.com',
        employeeCode: 'EMP-003',
        passwordResetNotes: `Reset requested by user on ${todayIso}`,
        isActive: false,
      },
    ];

    await act(async () => {
      root.render(
        React.createElement(ToastProvider, null,
          React.createElement(PasswordResetRequestsView, {
            requests: sampleRequests,
            loading: false,
            refreshing: false,
            canManage: true,
            onRefresh: async () => {},
          })
        )
      );
    });

    // 1. Verify Stats Cards Grid exists and displays correct numbers
    const statsGrid = host.querySelector('.password-reset-stats-grid');
    assert.ok(statsGrid, 'Password reset stats grid renders');

    const statCards = statsGrid.children;
    assert.equal(statCards.length, 4, 'Four stats cards are displayed');

    assert.ok(statsGrid.textContent.includes('Total Requests'), 'Shows Total Requests card');
    assert.ok(statsGrid.textContent.includes('Requested Today'), 'Shows Requested Today card');
    assert.ok(statsGrid.textContent.includes('Older Than 24h'), 'Shows Older Than 24h card');
    assert.ok(statsGrid.textContent.includes('Active Accounts'), 'Shows Active Accounts card');

    // Values: Total = 3, Today = 2, Older than 24h = 1, Active = 2
    assert.ok(statCards[0].textContent.includes('3'), 'Total requests is 3');
    assert.ok(statCards[1].textContent.includes('2'), 'Requested Today is 2');
    assert.ok(statCards[2].textContent.includes('1'), 'Older Than 24h is 1');
    assert.ok(statCards[3].textContent.includes('2'), 'Active Accounts is 2');

    // 2. Verify Filter exists next to the Search Bar in toolbar search container
    const toolbar = host.querySelector('.employee-directory-toolbar');
    assert.ok(toolbar, 'Employee directory toolbar renders');

    const searchContainer = toolbar.querySelector('.employee-directory-toolbar-search-container');
    assert.ok(searchContainer, 'Search container renders');

    const filterTrigger = searchContainer.querySelector('button[title="Filter password reset requests"]');
    assert.ok(filterTrigger, 'Filter dropdown trigger rendered next to search bar');

    // 3. Verify Table Rows initial state (all 3 rendered)
    const rows = host.querySelectorAll('tbody tr');
    assert.equal(rows.length, 3, 'Initial rows count is 3');

    // Table headers include Status
    const ths = [...host.querySelectorAll('thead th')].map(th => th.textContent.trim());
    assert.deepEqual(
      ths,
      ['Employee', 'Username', 'Registered email', 'Request', 'Status', 'Actions'],
      'Table header columns match specification'
    );

    // 4. Test clicking "Requested Today" stat card filters to today's requests
    await act(async () => {
      statCards[1].click();
    });

    const todayRows = host.querySelectorAll('tbody tr');
    assert.equal(todayRows.length, 2, 'Today filter shows 2 rows');
    assert.ok(todayRows[0].textContent.includes('John Doe'), 'Includes John Doe');
    assert.ok(todayRows[1].textContent.includes('Bob Discharged'), 'Includes Bob Discharged');

    // 5. Test clicking "Older Than 24h" stat card filters to older requests
    await act(async () => {
      statCards[2].click();
    });

    const olderRows = host.querySelectorAll('tbody tr');
    assert.equal(olderRows.length, 1, 'Older than 24h filter shows 1 row');
    assert.ok(olderRows[0].textContent.includes('Jane Smith'), 'Includes Jane Smith');

    // 6. Test clicking "Active Accounts" stat card
    await act(async () => {
      statCards[3].click();
    });

    const activeRows = host.querySelectorAll('tbody tr');
    assert.equal(activeRows.length, 2, 'Active accounts filter shows 2 rows');
    assert.ok(!activeRows[0].textContent.includes('Bob Discharged') && !activeRows[1].textContent.includes('Bob Discharged'), 'Excludes inactive Bob');

    // 7. Test Reset button clears filter
    const resetBtn = toolbar.querySelector('button[title="Reset all filters to default"]');
    assert.ok(resetBtn, 'Reset button appears when filter is active');

    await act(async () => {
      resetBtn.click();
    });

    const resetRows = host.querySelectorAll('tbody tr');
    assert.equal(resetRows.length, 3, 'Reset restores all 3 rows');

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
