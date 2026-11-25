import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';
import { readFile } from 'node:fs/promises';

test('Employee Approvals page: table columns, pending approvals filter button, row click and edit icon opening assign role full page like GRN, CSV icon removed', async () => {
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document, localStorage: window.localStorage, IS_REACT_ACT_ENVIRONMENT: true });
  const theme = document.createElement('style');
  theme.textContent = await readFile(new URL('../src/components/ErpDesignSystem.css', import.meta.url), 'utf8');
  document.head.append(theme);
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
        rejectionReason: 'Duplicate registration',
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
    let rejectionPayload;
    apis.userApi.reject=async(id,reason)=>{
      rejectionPayload={id,reason};
      const employee=mockAllUsers.find(employee=>employee.id===id);
      Object.assign(employee,{approvalStatus:'REJECTED',status:'REJECTED',isActive:false,rejectionReason:reason});
      const index=mockPendingUsers.findIndex(employee=>employee.id===id);if(index>=0)mockPendingUsers.splice(index,1);
      return {data:employee};
    };
    apis.roleApi.getAll = async () => ({data:[{id:1,name:'ROLE_STAFF',roleCode:'ROL-001',status:'ACTIVE'},{id:2,name:'ROLE_MANAGER',roleCode:'ROL-002',status:'ACTIVE'},{id:3,name:'ROLE_INACTIVE',status:'ACTIVE',isActive:false}]});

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
    assert.ok(pendingBtn.classList.contains('employee-approvals-review-button'), 'Pending Approvals button uses warehouse review styling');

    // 2. Verify Table Columns and proper alignments
    // Expected: Employee Code, Employee Name, Phone Number, Email, Registered, Status, Action
    const thElements = [...approvalSection.querySelectorAll('thead th')];
    const ths = thElements.map(th => th.textContent.trim());
    assert.deepEqual(
      ths,
      ['Employee Code', 'Employee Name', 'Phone Number', 'Email', 'Registered', 'Status', 'Action'],
      'Table headers match required columns'
    );
    const tableEl = approvalSection.querySelector('table');
    assert.equal(tableEl.style.tableLayout, 'fixed', 'Table uses fixed layout for balanced column spacing');
    assert.equal(thElements[5].style.width, '110px', 'Status column has fixed compact width of 110px');
    assert.equal(thElements[6].style.width, '120px', 'Action column has width of 120px');
    assert.equal(thElements[6].style.textAlign, 'right', 'Action column is right aligned');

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

    // 5. Verify Eye icon is removed from all rows, and CSV button is removed from toolbar
    const eyeIconAction = host.querySelector('[aria-label="View registration"]');
    assert.equal(eyeIconAction, null, 'Eye icon action button is removed');

    const csvBtn = toolbar.querySelector('button[title*="CSV"], button[aria-label*="CSV"]');
    assert.equal(csvBtn, null, 'CSV button is removed from approvals toolbar');

    // Verify Action column icons: ONLY Edit2 (Assign roles) and Printer (Print registration)
    const actionButtons = [...allRows[0].querySelectorAll('button')];
    const actionLabels = actionButtons.map(b => b.getAttribute('aria-label') || b.getAttribute('title'));
    assert.deepEqual(actionLabels, ['Assign roles', 'Print registration'], 'Action column keeps only edit (Assign roles) and print icons');

    // Verify Action column icons for APPROVED and REJECTED rows: ONLY Printer (no Assign roles edit icon)
    const bobActions = [...allRows[1].querySelectorAll('button')].map(b => b.getAttribute('aria-label') || b.getAttribute('title'));
    assert.deepEqual(bobActions, ['Print registration'], 'Rejected row action keeps only print icon (cannot edit rejected)');

    const carolActions = [...allRows[2].querySelectorAll('button')].map(b => b.getAttribute('aria-label') || b.getAttribute('title'));
    assert.deepEqual(carolActions, ['Print registration'], 'Approved row action keeps only print icon (cannot edit approved)');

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

    // 9. Clicking "Pending Approvals" button switches filter to PENDING and opens Warehouse Review page
    await act(async () => {
      pendingBtn.click();
    });
    const switchedPendingRows = approvalSection.querySelectorAll('tbody tr');
    assert.equal(switchedPendingRows.length, 1, 'Clicking Pending Approvals button filters to pending');
    assert.ok(switchedPendingRows[0].textContent.includes('Alice Johnson'), 'Pending row is Alice Johnson');

    assert.ok(approvalSection.classList.contains('onhold-warehouse-queue'), 'Section has onhold-warehouse-queue class');
    assert.ok(approvalSection.querySelector('.onhold-review-header'), 'Warehouse review header is rendered');
    assert.ok(approvalSection.querySelector('#warehouse-queue-title')?.textContent.includes('Pending Employee Approvals'), 'Pending Employee Approvals title matches');
    assert.equal(approvalSection.querySelector('.onhold-review-body .employee-approvals-review-button'), null, 'Pending Approvals button is removed from queue toolbar');
    assert.equal(approvalSection.querySelector('.onhold-review-body select[aria-label="Filter approvals by status"]'), null, 'Status filter is removed from queue toolbar');
    assert.equal(approvalSection.textContent.includes('awaiting review'), false, 'Footer text showing pending registrations awaiting review is removed');
    assert.equal(approvalSection.querySelector('.grn-form-actions'), null, 'Pinned footer actions with Close button is removed');
    const queueTable = approvalSection.querySelector('.onhold-review-body table');
    assert.equal(queueTable.style.tableLayout, 'auto', 'Queue columns size naturally to their contents');
    const queueThs = [...queueTable.querySelectorAll('thead th')];
    assert.equal(queueThs[6].style.textAlign, 'right', 'Queue table Action column is right aligned');
    const reviewBtn = switchedPendingRows[0].querySelector('.onhold-queue-review-action');
    assert.ok(reviewBtn, 'Action button renders as Review pill button');
    assert.equal(reviewBtn.textContent.trim(), 'Review');

    // 10. Verify clicking the row opens the Assign Role full page (like GRN, NOT a popup modal)
    assert.equal(host.querySelector('.modal-backdrop'), null, 'No modal backdrop initially');
    assert.equal(host.querySelector('.supplier-workspace-shell'), null, 'Workspace not open initially');

    await act(async () => {
      switchedPendingRows[0].click();
    });

    const workspace = host.querySelector('.supplier-workspace-shell');
    assert.ok(workspace, 'Opens assign role page in full-page workspace like GRN');
    assert.equal(host.querySelector('.modal-backdrop'), null, 'NOT a modal backdrop popup');
    assert.ok(workspace.textContent.includes('Assign Roles & Complete Approval'), 'Shows Assign Roles title');
    assert.ok(workspace.textContent.includes('Alice Johnson'), 'Displays employee full name');
    assert.ok(workspace.textContent.includes('EMP-0101'), 'Displays staff code');
    assert.ok(workspace.textContent.includes('Assign Roles & Permissions'), 'Shows Role assignment section');

    // Close workspace via header X
    const closeBtn = workspace.querySelector('[aria-label="Close assign role page"]');
    await act(async () => {
      closeBtn.click();
    });
    assert.equal(host.querySelector('.supplier-workspace-shell'), null, 'Full page workspace closed, back to table');

    // 11. Verify clicking the Edit icon also opens the Assign Role full page
    const freshRows = host.querySelectorAll('.employee-request-page tbody tr');
    const editBtn = freshRows[0].querySelector('[aria-label="Assign roles"]');
    assert.ok(editBtn, 'Edit icon exists');

    await act(async () => {
      editBtn.click();
    });

    const workspaceFromEdit = host.querySelector('.supplier-workspace-shell');
    assert.ok(workspaceFromEdit, 'Clicking edit icon opens assign role full page');

    // Verify left column has read-only employee details summary formatted like New Employee / New Supplier card
    assert.ok(workspaceFromEdit.textContent.includes('Registration details for review.'), 'Left column has Employee Details Summary');
    const summaryCard = workspaceFromEdit.querySelector('.allocation-receipt.allocation-inline-review');
    assert.ok(summaryCard, 'Summary card uses standard allocation-receipt allocation-inline-review classes matching New Employee/Supplier page');
    assert.equal(summaryCard.querySelector('.allocation-receipt-symbol'),null,'Summary uses the same simple heading as New Employee');
    assert.ok(summaryCard.querySelector('.allocation-receipt-heading'), 'Summary card has allocation-receipt-heading');
    assert.ok(summaryCard.querySelector('[data-status="PENDING"]'), 'Summary card has PENDING status badge');
    assert.ok(workspaceFromEdit.textContent.includes('Status'), 'Shows Status label in summary fields');
    assert.ok(workspaceFromEdit.textContent.includes('@alice.johnson'), 'Shows registration username in summary');
    assert.ok(workspaceFromEdit.textContent.includes('alice@example.com'), 'Shows email in summary');
    assert.ok(workspaceFromEdit.textContent.includes('+94 77 111 2233'), 'Shows phone in summary');
    assert.ok(summaryCard.textContent.includes('Assigned roles'), 'Shows Assigned Roles section in summary');

    // Verify right column has Employment Type dropdown marked Mandatory
    const empTypeSelect = workspaceFromEdit.querySelector('select[aria-label="Employment Type"]');
    assert.ok(empTypeSelect, 'Employment Type dropdown exists in right column');
    assert.deepEqual([...empTypeSelect.options].map(option=>option.value),['Full-time','Part-time','Contract'],'Approval uses the New Employee employment types');
    const typePicker=workspaceFromEdit.querySelector('[role="combobox"][aria-label="Employment Type"]');assert.ok(typePicker);
    await act(async()=>typePicker.click());
    const typeOptions=document.querySelector('[role="listbox"][aria-label="Employment Type options"]');assert.ok(typeOptions);
    assert.deepEqual([...typeOptions.querySelectorAll('[role="option"]')].map(option=>option.textContent),['Full-time','Part-time','Contract']);
    await act(async()=>typeOptions.querySelector('[data-value="Contract"]').click());assert.equal(empTypeSelect.value,'Contract');
    const rolesGrid=workspaceFromEdit.querySelector('[aria-label="Available employee roles"]');assert.ok(rolesGrid);
    assert.equal(rolesGrid.querySelectorAll('[role="checkbox"]').length,2,'All active assignable roles appear as cards');
    const roleSearch=workspaceFromEdit.querySelector('[aria-label="Search available roles"]');
    await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(roleSearch,'ROL-002');roleSearch.dispatchEvent(new window.Event('input',{bubbles:true}));});
    assert.equal(rolesGrid.querySelectorAll('[role="checkbox"]').length,1,'Role codes can be searched');
    await act(async()=>rolesGrid.querySelector('[role="checkbox"]').click());
    assert.equal(rolesGrid.querySelector('[role="checkbox"]').getAttribute('aria-checked'),'true');
    assert.ok(summaryCard.textContent.includes('Manager'),'Selected roles appear immediately in the summary');
    await act(async()=>rolesGrid.querySelector('[role="checkbox"]').click());assert.equal(rolesGrid.querySelector('[role="checkbox"]').getAttribute('aria-checked'),'false','Clicking an added role removes it');


    assert.ok(workspaceFromEdit.textContent.includes('(Mandatory)'), 'Employment Type is marked Mandatory');

    // Close via Cancel button
    const cancelBtn = [...workspaceFromEdit.querySelectorAll('button')].find(b => b.textContent.trim() === 'Cancel');
    await act(async () => {
      cancelBtn.click();
    });
    assert.equal(host.querySelector('.supplier-workspace-shell'), null, 'Workspace closed via Cancel button');

    // Close review queue via top close button
    const freshApprovalSection = host.querySelector('.employee-request-page');
    assert.ok(freshApprovalSection, 'Employee request page exists after closing workspace');
    const queueCloseBtn = freshApprovalSection.querySelector('.onhold-review-close');
    assert.ok(queueCloseBtn, 'Queue close button exists');
    await act(async () => {
      queueCloseBtn.click();
    });
    assert.equal(freshApprovalSection.querySelector('.onhold-review-header'), null, 'Queue header closed');
    assert.equal(freshApprovalSection.classList.contains('onhold-warehouse-queue'), false, 'Warehouse queue class removed');

    // Verify clicking rejected row opens read-only details popup modal (like employee list popup view)
    const tableRows = host.querySelectorAll('.employee-request-page tbody tr');
    assert.equal(tableRows.length, 3, 'All 3 rows visible');
    await act(async () => {
      tableRows[1].click();
    });
    const rejectedModal = host.querySelector('.glass-modal.supplier-floating-card');
    assert.ok(rejectedModal, 'Clicking rejected row opens registration details popup modal');
    assert.ok(rejectedModal.textContent.includes('Bob Smith'), 'Header shows Bob Smith');
    assert.ok(rejectedModal.textContent.includes('Rejected'), 'Shows Rejected status in popup');
    assert.ok(rejectedModal.textContent.includes('Rejection reason'));assert.ok(rejectedModal.textContent.includes('Duplicate registration'));
    assert.ok(rejectedModal.textContent.includes('Assigned roles'));
    assert.equal(rejectedModal.querySelector('button[aria-label="Pending Approvals"]'), null, 'Pending Approvals button is not rendered for rejected records');
    assert.equal(rejectedModal.querySelector('button[aria-label="Edit Registration"]'), null, 'Edit button is not rendered for rejected records');
    assert.equal(rejectedModal.querySelector('button[aria-label="Delete Employee"]'), null, 'Delete button is not rendered for rejected records');
    const rejectedCloseBtn = rejectedModal.querySelector('button[data-close]');
    assert.ok(rejectedCloseBtn, 'Close button is rendered');
    await act(async () => {
      rejectedCloseBtn.click();
    });
    assert.equal(host.querySelector('.glass-modal.supplier-floating-card'), null, 'Rejected popup closed');

    // Verify clicking approved row opens details popup modal with Approved status (read-only in approvals view)
    await act(async () => {
      tableRows[2].click();
    });
    const approvedModal = host.querySelector('.glass-modal.supplier-floating-card');
    assert.ok(approvedModal, 'Clicking approved row opens registration details popup modal');
    assert.ok(approvedModal.textContent.includes('Carol White'), 'Shows Carol White in popup');
    assert.ok(approvedModal.textContent.includes('APPROVED'), 'Shows Approved status in popup');
    assert.equal(approvedModal.textContent.includes('Status reason'), false, 'Status reason is removed from approved popup');
    assert.ok(approvedModal.textContent.includes('Assigned roles'));assert.ok(approvedModal.textContent.includes('Staff'));
    assert.equal(approvedModal.querySelector('button[aria-label="Pending Approvals"]'), null, 'Pending Approvals button is not rendered for approved records');
    assert.equal(approvedModal.querySelector('button[aria-label="Edit Registration"]'), null, 'Edit button is not rendered for approved records in approvals view');
    assert.equal(approvedModal.querySelector('button[aria-label="Delete Employee"]'), null, 'Delete button is not rendered in approval popup view for approved records');
    await act(async () => {
      approvedModal.querySelector('button[data-close]').click();
    });
    assert.equal(host.querySelector('.glass-modal.supplier-floating-card'), null, 'Approved popup closed');

    // Verify clicking pending row opens details popup modal with Pending status, Pending Approvals button, and NO Delete or Status reason
    await act(async () => {
      tableRows[0].click();
    });
    const pendingModal = host.querySelector('.glass-modal.supplier-floating-card');
    assert.ok(pendingModal, 'Clicking pending row opens registration details popup modal');
    assert.ok(pendingModal.textContent.includes('Alice Johnson'), 'Shows Alice Johnson in popup');
    assert.ok(pendingModal.textContent.includes('PENDING'), 'Shows Pending status in popup');
    assert.equal(pendingModal.textContent.includes('Status reason'), false, 'Status reason is removed from pending popup');
    assert.ok(pendingModal.textContent.includes('Assigned roles'));
    assert.equal(pendingModal.querySelector('button[aria-label="Delete Employee"]'), null, 'Delete button is not rendered in approval popup view for pending records');
    const pendingApprovalBtn = pendingModal.querySelector('button[aria-label="Pending Approvals"]');
    assert.ok(pendingApprovalBtn, 'Pending Approvals button exists in pending popup');
    assert.ok(pendingApprovalBtn.textContent.includes('Pending Approvals'), 'Button text is Pending Approvals');
    await act(async () => {
      pendingApprovalBtn.click();
    });
    const workspaceFromPendingPopup = host.querySelector('.supplier-workspace-shell');
    assert.ok(workspaceFromPendingPopup, 'Clicking Edit in pending popup opens assign role edit page');
    await act(async () => {
      workspaceFromPendingPopup.querySelector('[aria-label="Close assign role page"]').click();
    });
    assert.equal(host.querySelector('.supplier-workspace-shell'), null, 'Assign role edit page closed');

    // 12. Verify that on the Employee List tab, the approval button is removed from beside the search bar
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
    const employeePage = host.querySelector('.erp-page');
    assert.ok(['0', '0px', '', 'normal'].includes(window.getComputedStyle(employeePage).gap), 'Employee hub matches Customer page without flex gap inflating header/tab spacing');
    assert.equal(window.getComputedStyle(employeePage.querySelector('.erp-page-header')).marginBottom, '16px', 'Employee header uses Customer page 16px margin below heading');
    assert.equal(window.getComputedStyle(employeePage.querySelector('.erp-tabs')).marginBottom, '16px', 'Employee tabs use Customer page 16px margin above search bar');
    const newEmpBtn = [...listToolbar.querySelectorAll('button')].find(b => b.textContent.includes('New Employee'));
    assert.ok(newEmpBtn, 'New Employee button exists beside the search bar in Employee List');
    const listPendingBtn = [...listToolbar.querySelectorAll('button')].find(b => b.textContent.includes('Approvals'));
    assert.equal(listPendingBtn, undefined, 'Approvals button is removed from employee list toolbar');

    // Tab navigation to Approvals remains available on the main tab header
    const approvalsTab = [...host.querySelectorAll('.erp-tab')].find(tab => tab.textContent.includes('Approvals'));
    assert.ok(approvalsTab, 'Approvals main tab exists');
    await act(async () => {
      approvalsTab.click();
    });

    const activeTab = host.querySelector('.erp-tab[data-active="true"]');
    assert.ok(activeTab && activeTab.textContent.includes('Approvals'), 'Clicking Approvals tab navigates to Approvals tab');
    const filter=host.querySelector('[aria-label="Filter approvals by status"]');
    if(filter){await act(async()=>filter.click());await act(async()=>document.querySelector('[role="option"][data-value="ALL"]').click());}
    const alice=[...host.querySelectorAll('.employee-request-page tbody tr')].find(row=>row.textContent.includes('Alice Johnson'));
    await act(async()=>alice.click());
    const openApproval=host.querySelector('[aria-label="Employee details"] [aria-label="Pending Approvals"]');
    if(openApproval)await act(async()=>openApproval.click());
    const reject=[...host.querySelectorAll('button')].find(button=>button.textContent.includes('Reject Registration'));
    await act(async()=>reject.click());
    const rejection=document.querySelector('[aria-label="Reject registration"]');assert.ok(rejection);
    const confirmReject=[...rejection.querySelectorAll('button')].find(button=>button.textContent.includes('Confirm & Reject'));
    assert.equal(confirmReject.disabled,true,'A rejection requires a reason');
    const input=rejection.querySelector('[aria-label="Rejection reason"]');
    const enterReason=async value=>act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(input,value);input.dispatchEvent(new window.Event('input',{bubbles:true}));});
    await enterReason('   ');assert.equal(confirmReject.disabled,true);
    await enterReason(' Duplicate employee record ');assert.equal(confirmReject.disabled,false);
    await act(async()=>confirmReject.click());
    assert.deepEqual(rejectionPayload,{id:101,reason:'Duplicate employee record'});
    assert.equal(host.querySelector('.supplier-workspace-shell'),null,'Rejection returns to the approvals list');
    const rejectedAlice=[...host.querySelectorAll('.employee-request-page tbody tr')].find(row=>row.textContent.includes('Alice Johnson'));
    await act(async()=>rejectedAlice.click());
    assert.ok(host.querySelector('[aria-label="Employee details"]').textContent.includes('Duplicate employee record'),'Saved rejection reason appears when reopening details');


  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
