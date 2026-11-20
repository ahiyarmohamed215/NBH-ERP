import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('Employee Approvals page table columns, pending approvals button, row click popup, and eye icon removal', async () => {
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, IS_REACT_ACT_ENVIRONMENT: true });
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

    const mockPendingUsers = [
      {
        id: 101,
        username: 'alice.johnson',
        fullName: 'Alice Johnson',
        employeeCode: 'EMP-0101',
        phone: '+94 77 111 2233',
        email: 'alice@example.com',
        approvalStatus: 'PENDING',
        status: 'PENDING',
        roles: [],
        createdAt: '2025-03-01T10:00:00Z',
      },
    ];

    const mockAllUsers = [
      {
        id: 101,
        username: 'alice.johnson',
        fullName: 'Alice Johnson',
        employeeCode: 'EMP-0101',
        phone: '+94 77 111 2233',
        email: 'alice@example.com',
        approvalStatus: 'PENDING',
        status: 'PENDING',
        roles: [],
        createdAt: '2025-03-01T10:00:00Z',
      },
      {
        id: 102,
        username: 'bob.smith',
        fullName: 'Bob Smith',
        employeeCode: 'EMP-0102',
        phone: '+94 77 222 3344',
        email: 'bob@example.com',
        approvalStatus: 'REJECTED',
        status: 'REJECTED',
        roles: [],
        createdAt: '2025-03-02T10:00:00Z',
      },
      {
        id: 103,
        username: 'carol.white',
        fullName: 'Carol White',
        employeeCode: 'EMP-0103',
        phone: '+94 77 333 4455',
        email: 'carol@example.com',
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        isActive: true,
        roles: ['ROLE_STAFF'],
        createdAt: '2025-03-03T10:00:00Z',
      },
    ];

    apis.userApi.getAll = async () => ({ data: { content: mockAllUsers } });
    apis.userApi.getPending = async () => ({ data: { content: mockPendingUsers } });
    apis.userApi.getResetRequests = async () => ({ data: [] });
    apis.roleApi.getAll = async () => ({ data: [] });

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: EmployeesHub } = await server.ssrLoadModule('/src/views/EmployeesHub.jsx');

    await act(async () => {
      root.render(
        React.createElement(AuthProvider, null,
          React.createElement(ToastProvider, null,
            React.createElement(EmployeesHub, { activeSubTab: 'pending-approvals' })
          )
        )
      );
    });

    // 1. Verify button beside search bar called 'Pending Approvals'
    const approvalSection = host.querySelector('.employee-request-page');
    assert.ok(approvalSection, 'Approvals page section renders');

    const toolbar = approvalSection.querySelector('.employee-directory-toolbar');
    assert.ok(toolbar, 'Toolbar exists');

    const searchContainer = toolbar.querySelector('.employee-directory-toolbar-search-container');
    assert.ok(searchContainer, 'Search container exists');

    const pendingBtn = [...searchContainer.querySelectorAll('button')].find(b => b.textContent.includes('Pending Approvals'));
    assert.ok(pendingBtn, 'Button beside the search bar called "Pending Approvals" exists');

    // 2. Verify Table Columns
    // Expected: Employee Code, Name and Username, Phone Number, Email, Registered, Status, Action
    const ths = [...approvalSection.querySelectorAll('thead th')].map(th => th.textContent.trim());
    assert.deepEqual(
      ths,
      ['Employee Code', 'Name and Username', 'Phone Number', 'Email', 'Registered', 'Status', 'Action'],
      'Table headers match required columns'
    );

    // 3. Verify Status Filter Dropdown exists with required options
    const statusFilterTrigger = toolbar.querySelector('button[title="Filter approvals by status"]');
    assert.ok(statusFilterTrigger, 'Status filter trigger exists');

    await act(async () => {
      statusFilterTrigger.click();
    });

    const statusOptions = [...document.querySelectorAll('[role="option"]')];
    const optionValues = statusOptions.map(o => o.getAttribute('data-value'));
    assert.deepEqual(
      optionValues,
      ['ALL', 'PENDING', 'REJECTED', 'APPROVED'],
      'Status filter includes ALL, PENDING, REJECTED, and APPROVED'
    );

    await act(async () => {
      statusFilterTrigger.click();
    });

    // 4. Verify Table Row Content for ALL statuses (Alice - PENDING, Bob - REJECTED, Carol - APPROVED)
    const allRows = approvalSection.querySelectorAll('tbody tr');
    assert.equal(allRows.length, 3, 'All 3 registration rows rendered when filter is ALL');

    // Row 0: Alice
    assert.ok(allRows[0].textContent.includes('EMP-0101'), 'Row 1 displays EMP-0101');
    assert.ok(allRows[0].textContent.includes('Alice Johnson'), 'Row 1 displays Alice Johnson');
    assert.ok(allRows[0].textContent.includes('@alice.johnson'), 'Row 1 displays @alice.johnson');
    assert.ok(allRows[0].textContent.includes('+94 77 111 2233'), 'Row 1 displays phone');
    assert.ok(allRows[0].textContent.includes('alice@example.com'), 'Row 1 displays email');
    assert.ok(allRows[0].textContent.includes('PENDING'), 'Row 1 displays PENDING status');

    // Row 1: Bob
    assert.ok(allRows[1].textContent.includes('EMP-0102'), 'Row 2 displays EMP-0102');
    assert.ok(allRows[1].textContent.includes('Bob Smith'), 'Row 2 displays Bob Smith');
    assert.ok(allRows[1].textContent.includes('Rejected'), 'Row 2 displays Rejected status');

    // Row 2: Carol
    assert.ok(allRows[2].textContent.includes('EMP-0103'), 'Row 3 displays EMP-0103');
    assert.ok(allRows[2].textContent.includes('Carol White'), 'Row 3 displays Carol White');
    assert.ok(allRows[2].textContent.includes('APPROVED'), 'Row 3 displays APPROVED status');

    // 5. Verify Eye icon is removed from all rows
    const eyeIconAction = host.querySelector('[aria-label="View registration"]');
    assert.equal(eyeIconAction, null, 'Eye icon action button is removed');

    // 6. Test Filtering by PENDING using status filter
    await act(async () => {
      statusFilterTrigger.click();
    });
    const pendingOption = [...document.querySelectorAll('[role="option"]')].find(o => o.getAttribute('data-value') === 'PENDING');
    await act(async () => {
      pendingOption.click();
    });
    const pendingRows = approvalSection.querySelectorAll('tbody tr');
    assert.equal(pendingRows.length, 1, 'Only 1 row rendered for PENDING filter');
    assert.ok(pendingRows[0].textContent.includes('Alice Johnson'), 'PENDING row is Alice Johnson');

    // 7. Test Filtering by REJECTED using status filter
    await act(async () => {
      statusFilterTrigger.click();
    });
    const rejectedOption = [...document.querySelectorAll('[role="option"]')].find(o => o.getAttribute('data-value') === 'REJECTED');
    await act(async () => {
      rejectedOption.click();
    });
    const rejectedRows = approvalSection.querySelectorAll('tbody tr');
    assert.equal(rejectedRows.length, 1, 'Only 1 row rendered for REJECTED filter');
    assert.ok(rejectedRows[0].textContent.includes('Bob Smith'), 'REJECTED row is Bob Smith');

    // 8. Test Filtering by APPROVED using status filter
    await act(async () => {
      statusFilterTrigger.click();
    });
    const approvedOption = [...document.querySelectorAll('[role="option"]')].find(o => o.getAttribute('data-value') === 'APPROVED');
    await act(async () => {
      approvedOption.click();
    });
    const approvedRows = approvalSection.querySelectorAll('tbody tr');
    assert.equal(approvedRows.length, 1, 'Only 1 row rendered for APPROVED filter');
    assert.ok(approvedRows[0].textContent.includes('Carol White'), 'APPROVED row is Carol White');

    // 9. Clicking "Pending Approvals" button switches filter to PENDING
    await act(async () => {
      pendingBtn.click();
    });
    const switchedPendingRows = approvalSection.querySelectorAll('tbody tr');
    assert.equal(switchedPendingRows.length, 1, 'Clicking Pending Approvals button filters to pending');
    assert.ok(switchedPendingRows[0].textContent.includes('Alice Johnson'), 'Pending row is Alice Johnson');

    // 10. Verify clicking the row opens the popup
    assert.equal(host.querySelector('.glass-modal'), null, 'Modal not open initially');

    await act(async () => {
      switchedPendingRows[0].click();
    });

    const modal = host.querySelector('.glass-modal');
    assert.ok(modal, 'Clicking row opens the pending employee popup');
    assert.ok(modal.textContent.includes('Alice Johnson'), 'Popup displays employee details');
    assert.ok(modal.textContent.includes('@alice.johnson'), 'Popup displays username');

    // Close modal
    await act(async () => {
      modal.querySelector('button[title="Close"]').click();
    });
    assert.equal(host.querySelector('.glass-modal'), null, 'Modal closed');

    // 6. Verify that on the Employee List tab, the button beside the search bar also exists and switches to approvals
    await act(async () => {
      root.render(
        React.createElement(AuthProvider, null,
          React.createElement(ToastProvider, null,
            React.createElement(EmployeesHub, { activeSubTab: 'list' })
          )
        )
      );
    });

    const listToolbar = host.querySelector('.master-toolbar');
    assert.ok(listToolbar, 'Master toolbar on employee list exists');
    const listPendingBtn = [...listToolbar.querySelectorAll('button')].find(b => b.textContent.includes('Approvals'));
    assert.ok(listPendingBtn, 'Approvals button exists beside the search bar in Employee List');

    await act(async () => {
      listPendingBtn.click();
    });

    const activeTab = host.querySelector('.erp-tab[data-active="true"]');
    assert.ok(activeTab && activeTab.textContent.includes('Approvals'), 'Clicking Approvals button navigates to Approvals tab');

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
