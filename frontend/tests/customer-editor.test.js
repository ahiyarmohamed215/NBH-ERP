import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useState } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';
import { readFile } from 'node:fs/promises';

test('CustomerEditorModal uses unified single textbox phone input with +94 badge and 9-digit max', async () => {
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);

  try {
    const theme = document.createElement('style');
    theme.textContent = (await Promise.all([
      'components/AllocationWorkspace.css',
      'components/SupplierEditorModal.css',
      'views/CustomersHub.css',
    ].map(path => readFile(new URL('../src/' + path, import.meta.url), 'utf8')))).join('\n');
    document.head.append(theme);

    const { default: Editor } = await server.ssrLoadModule('/src/components/CustomerEditorModal.jsx');

    function Harness({ initialPhone = '', editing = null, groups = [] }) {
      const [form, setForm] = useState({
        name: 'Apex Supermarket',
        code: 'CUST-001',
        contactPerson: 'Jane Doe',
        phone: initialPhone,
        phoneCountry: 'LK',
        email: 'jane@apex.com',
        creditLimit: '50000',
        address: '123 Market Street, Colombo',
        customerGroupIds: [],
      });
      return React.createElement(Editor, {
        form,
        setForm,
        customerGroups: groups,
        editing,
        saving: false,
        onClose: () => {},
        onSubmit: () => {},
      });
    }

    await act(async () => root.render(React.createElement(Harness, { initialPhone: '' })));

    // 0. Workspace spacing matches New Employee page
    const shell = host.querySelector('.supplier-workspace-shell.customer-workspace-shell');
    const workspace = shell?.querySelector('.allocation-workspace.supplier-editor.customer-editor');
    assert.ok(workspace, 'CustomerEditorModal uses customer-workspace-shell and customer-editor classes');
    assert.equal(window.getComputedStyle(shell).padding, '0px', 'Customer workspace shell removes extra outer padding like New Employee');
    assert.equal(window.getComputedStyle(workspace.querySelector('.allocation-workspace-body')).padding, '12px', 'Customer workspace body uses 12px padding like New Employee');
    assert.equal(window.getComputedStyle(workspace.querySelector('.allocation-workspace-body')).gap, '12px', 'Customer workspace body uses 12px column gap like New Employee');
    const fields = workspace.querySelector('fieldset.supplier-editor-fields');
    const addressField = workspace.querySelector('.customer-address-field');
    const addressInput = workspace.querySelector('#customer-address');
    assert.ok(addressField && addressInput, 'Customer address field and textarea exist');
    assert.equal(window.getComputedStyle(fields).gridTemplateRows, 'auto auto auto auto minmax(80px, 1fr)', 'Address row expands to align with user input and summary bottom above footer border');
    assert.equal(window.getComputedStyle(addressField).display, 'flex');
    assert.equal(window.getComputedStyle(addressInput).flexGrow, '1');

    // 1. Phone prefix & single textbox layout
    const phonePrefix = host.querySelector('.employee-phone-prefix');
    assert.ok(phonePrefix, 'Register-style country code prefix badge is rendered');
    assert.ok(phonePrefix.textContent.includes('+94'), 'Phone prefix displays Sri Lanka +94 code');

    const phoneInput = host.querySelector('input[name="phone"]');
    assert.ok(phoneInput, 'Contact number input rendered');
    assert.equal(phoneInput.maxLength, 9, 'Contact number input max length is 9');
    assert.equal(phoneInput.placeholder, '771234567', 'Contact number input has placeholder 771234567');
    assert.equal(phoneInput.getAttribute('aria-label'), 'Contact number');

    // 2. Typing into phone input formats with signupPhoneInput
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(phoneInput, '0771234567');
      phoneInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      phoneInput.dispatchEvent(new window.Event('change', { bubbles: true }));
    });

    assert.equal(phoneInput.value, '771234567', 'Leading 0 is stripped and formatted as 9 national digits');

    // 3. Pasting formatted number
    await act(async () => {
      const pasteEvent = new window.Event('paste', { bubbles: true });
      pasteEvent.clipboardData = { getData: () => '+94 71 987 6543' };
      phoneInput.dispatchEvent(pasteEvent);
    });

    assert.equal(phoneInput.value, '719876543', 'Pasted phone is normalized to national 9 digits');

    // 4. Check summary card matches Product summary structure
    const summaryCard = host.querySelector('.allocation-receipt');
    assert.ok(summaryCard, 'Summary card exists');
    assert.equal(summaryCard.querySelector('.allocation-receipt-heading p')?.textContent, 'Details you have entered.', 'Summary subtitle matches Product summary');
    assert.equal(summaryCard.querySelectorAll('.allocation-receipt-section').length, 1, 'Summary uses a single unified details section like Product summary');
    assert.equal(summaryCard.querySelectorAll('.allocation-receipt-notes').length, 1, 'Summary uses a single bottom notes section like Product summary');
    assert.equal(summaryCard.querySelector('.allocation-receipt-section > h4')?.textContent, 'Customer');
    assert.deepEqual(
      Array.from(summaryCard.querySelectorAll('dt')).map((label) => label.textContent),
      ['Customer code', 'Assigned staff', 'Customer groups', 'Contact person', 'Phone', 'Email', 'Credit limit'],
      'New customer summary puts all detail rows in one list without Status'
    );
    assert.ok(summaryCard.textContent.includes('+94 719876543'), 'Summary card renders normalized +94 phone number');
    const nameInputEl = host.querySelector('input[name="name"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(nameInputEl, '');
      nameInputEl.dispatchEvent(new window.Event('input', { bubbles: true }));
      nameInputEl.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    assert.equal(summaryCard.querySelector('.allocation-receipt-section > strong')?.textContent, 'Customer name not entered', 'Empty customer name uses Product-style fallback');
    await act(async () => root.render(React.createElement(Harness, {editing: {id: 1, isActive: true}})));
    assert.equal(Array.from(host.querySelector('[aria-label="Customer summary"]').querySelectorAll('dt'))[0]?.textContent, 'Status', 'Edit customer summary keeps Status first');

    // 5. Assign multiple active customer groups via search bar dropdown
    const sampleGroups = [
      { id: 1, groupCode: 'GRP-001', groupName: 'Wholesale A', assignedStaffId: 5, assignedStaffName: 'Kasun', isActive: true, status: 'ACTIVE' },
      { id: 2, groupCode: 'GRP-002', groupName: 'Retail B', assignedStaffId: 5, assignedStaffName: 'Kasun', isActive: true, status: 'ACTIVE' },
      { id: 3, groupCode: 'GRP-003', groupName: 'Other Staff Group', assignedStaffId: 6, assignedStaffName: 'Nimal', isActive: true, status: 'ACTIVE' },
      { id: 4, groupCode: 'GRP-004', groupName: 'Paused Group', isActive: false, status: 'INACTIVE' },
      { id: 5, groupCode: 'GRP-005', groupName: 'Draft Group', isActive: false, isDraft: true, status: 'DRAFT' },
    ];
    await act(async () => root.render(React.createElement(Harness, { groups: sampleGroups })));
    const groupInput = host.querySelector('[aria-label="Assign Customer Group"]');
    assert.ok(groupInput, 'Customer group search input rendered');
    await act(async () => groupInput.focus());
    const options = Array.from(document.querySelectorAll('[aria-label="Available active customer groups"] [role="option"]'));
    assert.equal(options.length, 3, 'Only active non-draft groups appear in dropdown');
    assert.ok(!options.some(opt => opt.textContent.includes('Paused Group') || opt.textContent.includes('Draft Group')));

    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(groupInput, 'Wholesale');
      groupInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      groupInput.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
    const filteredOpts = Array.from(document.querySelectorAll('[aria-label="Available active customer groups"] [role="option"]'));
    assert.equal(filteredOpts.length, 1);
    await act(async () => filteredOpts[0].click());

    // After selecting Group 1 (Kasun), clearing query shows Other Staff Group (Nimal) disabled while Retail B (Kasun) remains selectable
    const clearBtn = host.querySelector('[aria-label="Clear assigned customer groups"]');
    assert.ok(clearBtn);
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(groupInput, '');
      groupInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      groupInput.dispatchEvent(new window.Event('change', { bubbles: true }));
      groupInput.focus();
    });
    const afterFirstOpts = Array.from(document.querySelectorAll('[aria-label="Available active customer groups"] [role="option"]'));
    const conflictOpt = afterFirstOpts.find(opt => opt.textContent.includes('Other Staff Group'));
    const retailOpt = afterFirstOpts.find(opt => opt.textContent.includes('Retail B'));
    assert.equal(conflictOpt.disabled, true, 'Group owned by different staff is disabled');
    assert.equal(retailOpt.disabled, false, 'Group owned by same staff remains selectable');
    await act(async () => retailOpt.click());

    assert.equal(host.querySelector('.customer-group-select [aria-label="Assigned customer groups"]'), null, 'Added group chips are hidden below the Assign Customer Group input');
    const summaryPanel = host.querySelector('[aria-label="Customer summary"]');
    const chips = summaryPanel.querySelector('[aria-label="Assigned customer groups"]');
    assert.ok(chips && chips.textContent.includes('Wholesale A') && chips.textContent.includes('Retail B'), 'Multiple group chips render clearly in Customer summary');
    assert.ok(summaryPanel.textContent.includes('Kasun'), 'Summary reflects assigned staff');

    await act(async () => summaryPanel.querySelector('[aria-label="Remove Wholesale A"]').click());
    assert.ok(!summaryPanel.querySelector('[aria-label="Assigned customer groups"]').textContent.includes('Wholesale A'));
    assert.ok(summaryPanel.querySelector('[aria-label="Assigned customer groups"]').textContent.includes('Retail B'));


  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});
