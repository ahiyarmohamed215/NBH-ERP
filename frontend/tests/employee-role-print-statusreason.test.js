import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useState } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';
import {
  generateEmployeeProfileHtml,
  generateEmployeeDirectoryHtml,
  getEmployeeStatus,
  getStaffCode,
  formatRoleList,
} from '../src/utils/employeePrint.js';

test('1. Employee creation without assigning a role succeeds without validation errors', async () => {
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);

  try {
    const { default: EmployeeEditorModal } = await server.ssrLoadModule('/src/components/EmployeeEditorModal.jsx');
    let submittedState = null;

    function Harness() {
      const [form, setForm] = useState({
        fullName: 'Jane Doe',
        username: 'janedoe',
        email: 'jane@example.com',
        phone: '0771234567',
        phoneCountry: 'LK',
        password: 'Password123!',
        roles: [], // No roles assigned!
        employeeType: 'Full-time',
      });

      return React.createElement(EmployeeEditorModal, {
        form,
        setForm,
        editing: false,
        saving: false,
        roles: [{ id: 1, name: 'ROLE_SALES', status: 'ACTIVE' }],
        onClose: () => {},
        onSubmit: (_event, state) => {
          submittedState = state || 'CREATE';
        },
      });
    }

    await act(async () => root.render(React.createElement(Harness)));

    // Ensure the Assign Role label indicates optional and does not say required
    const roleLabel = host.querySelector('.supplier-editor-field span');
    assert.ok(host.textContent.includes('Assign Role'), 'Has Assign Role field');
    assert.ok(host.textContent.includes('(Optional)'), 'Assign Role is marked as Optional');
    assert.equal(host.querySelector('.supplier-required'), null, 'No required badge on role field');

    // Submit the form
    const formElement = host.querySelector('form');
    await act(async () => {
      formElement.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });

    // Form should submit successfully even with roles: []
    assert.equal(submittedState, 'CREATE', 'Form submitted successfully without roles');
    assert.equal(host.querySelectorAll('.supplier-field-error').length, 0, 'No validation errors occurred');
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});

test('2. Employee list renders draft print icon and shows Status immediately after Joined Date', async () => {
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
      data: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: ['USER_VIEW', 'USER_MANAGE'] },
    });

    const mockEmployees = [
      {
        id: 10,
        username: 'john.smith',
        fullName: 'John Smith',
        employeeCode: 'EMP-0010',
        phone: '+94 77 123 4567',
        email: 'john@example.com',
        isActive: true,
        approvalStatus: 'APPROVED',
        status: 'ACTIVE',
        statusReason: 'Regular staff member',
        roles: ['ROLE_SALES'],
        createdAt: '2025-01-15T00:00:00Z',
      },
      {
        id: 11,
        username: 'draft.user',
        fullName: 'Draft Staff',
        employeeCode: 'EMP-0011',
        phone: '+94 77 999 8888',
        email: 'draft@example.com',
        isActive: false,
        approvalStatus: 'DRAFT',
        status: 'DRAFT',
        statusReason: 'Awaiting HR verification',
        roles: [],
        createdAt: '2025-02-01T00:00:00Z',
      },
    ];

    apis.userApi.getAll = async () => ({ data: { content: mockEmployees } });
    apis.roleApi.getAll = async () => ({ data: [{ id: 1, name: 'ROLE_SALES', status: 'ACTIVE' }] });

    const { default: EmployeesHub } = await server.ssrLoadModule('/src/views/EmployeesHub.jsx');
    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');

    await act(async () => {
      root.render(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(
            AuthProvider,
            { initialUser: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: ['USER_VIEW', 'USER_MANAGE'] } },
            React.createElement(EmployeesHub, { initialTab: 'all' })
          )
        )
      );
    });

    // Verify status follows joined without a status reason column
    const headers = [...host.querySelectorAll('thead th')].map((th) => th.textContent.trim());
    const joinedIdx = headers.indexOf('JOINED');
    const statusReasonIdx = headers.indexOf('STATUS REASON');
    const statusIdx = headers.indexOf('STATUS');

    assert.ok(joinedIdx !== -1, 'Table contains JOINED column');
    assert.equal(statusReasonIdx, -1, 'Status reason column is removed');
    assert.equal(statusIdx, joinedIdx + 1, 'Status follows Joined');

    // Verify active employee row has a Print button, draft row allows only edit/delete
    const rows = [...host.querySelectorAll('tbody tr')];
    assert.equal(rows.length, 2, 'Two employee rows rendered');

    const draftRow = rows.find((r) => r.textContent.includes('Draft Staff'));
    assert.ok(draftRow, 'Draft staff row found');

    const activeRow = rows.find((r) => !r.textContent.includes('Draft Staff'));
    assert.ok(activeRow, 'Active staff row found');
    const activePrintBtn = activeRow.querySelector('[aria-label="Print Employee Profile (A4)"]');
    assert.ok(activePrintBtn, 'Active employee row has a print button');

    const draftPrintBtn = draftRow.querySelector('[aria-label="Print Employee Profile (A4)"]');
    assert.equal(draftPrintBtn, null, 'Draft employee row omits print button');

    // Status reasons remain outside the directory table
    assert.ok(!draftRow.textContent.includes('Awaiting HR verification'), 'Draft row omits status reason');
    assert.ok(!rows[0].textContent.includes('Regular staff member'), 'Active row omits status reason');
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});

test('3. On-Hold Bill styled print templates generate proper header, footer, metadata, and details', () => {
  const sampleEmp = {
    id: 15,
    username: 'chamara.p',
    fullName: 'Chamara Perera',
    employeeCode: 'STAFF-0015',
    phone: '+94 77 123 4567',
    email: 'chamara@nbh.lk',
    employeeType: 'Full-time',
    statusReason: 'Permanent sales manager appointment',
    approvalStatus: 'APPROVED',
    isActive: true,
    roles: ['ROLE_SALES_MANAGER', 'ROLE_INVENTORY_VIEW'],
    createdAt: '2025-01-20T08:30:00Z',
  };

  // Single profile print HTML
  const singleHtml = generateEmployeeProfileHtml(sampleEmp);

  // Check Onhold Bill brand header
  assert.ok(singleHtml.includes('NBH LANKA (PVT) LTD'), 'Contains NBH company brand name');
  assert.ok(singleHtml.includes('Distribution, Wholesale &amp; Enterprise Retail Solutions'), 'Contains company subtitle');
  assert.ok(singleHtml.includes('EMPLOYEE PROFILE'), 'Contains document title');
  assert.ok(singleHtml.includes('STAFF-0015'), 'Contains staff code');
  assert.ok(singleHtml.includes('status-badge-success'), 'Contains active status badge');

  // Check print controls
  assert.ok(singleHtml.includes('data-print-action="print"'), 'Contains print button');
  assert.ok(singleHtml.includes('data-print-action="close"'), 'Contains close button');

  // Check metadata section has Joined Date and Status Reason
  assert.ok(singleHtml.includes('Joined Date:'), 'Contains Joined Date in metadata');
  assert.ok(singleHtml.includes('Status Reason:'), 'Contains Status Reason in metadata');
  assert.ok(singleHtml.includes('Permanent sales manager appointment'), 'Contains status reason value');

  // Check signature on-hold bill navy table header #0b3b6d
  assert.ok(singleHtml.includes('#0b3b6d'), 'Contains signature navy onhold bill table header color');

  // Check footer matching on-hold bill footer
  assert.ok(singleHtml.includes('NBH ERP • HUMAN RESOURCES MANAGEMENT'), 'Contains HR footer branding');
  assert.ok(singleHtml.includes('Confidential Business Record — Internal Personnel Data Only'), 'Contains confidentiality note');
  assert.ok(singleHtml.includes('PRINTED ON'), 'Contains printed on block');

  // Bulk directory print HTML
  const bulkHtml = generateEmployeeDirectoryHtml([sampleEmp], { search: 'chamara', status: 'ACTIVE' });
  assert.ok(bulkHtml.includes('EMPLOYEE DIRECTORY &amp; STAFF ROSTER'), 'Contains bulk roster title');
  assert.ok(bulkHtml.includes('STAFF CODE'), 'Contains STAFF CODE column header');
  assert.ok(bulkHtml.includes('JOINED'), 'Contains JOINED column header');
  assert.ok(bulkHtml.includes('STATUS REASON'), 'Contains STATUS REASON column header');
  assert.ok(bulkHtml.includes('Permanent sales manager appointment'), 'Contains row status reason');
  assert.ok(bulkHtml.includes('Total Staff'), 'Contains summary count box');
});

 test('Employee profile and directory share print branding and reserve page space', () => {
  const person = { id: 1, fullName: 'Sample Employee', employeeType: 'Contract', approvalStatus: 'APPROVED', roles: [] };
  for (const html of [generateEmployeeProfileHtml(person), generateEmployeeDirectoryHtml(Array.from({length: 100}, (_, id) => ({...person, id: id + 1})))]) {
    const expectedPages = html.includes('directory-page') ? 50 : 1;
    assert.equal((html.match(/<header class="document-header">/g) || []).length, expectedPages);
    assert.equal((html.match(/<footer class="document-footer">/g) || []).length, expectedPages);
    assert.ok(html.includes('top: -30mm'));
    assert.ok(html.includes('bottom: -17mm'));
    assert.ok(html.includes('margin: 40mm'));
    assert.ok(html.includes('display: table-header-group'));
    assert.ok(html.includes('Contract'));
    assert.ok(html.includes('APPROVED'));
  }
 });
