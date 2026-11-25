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

    function Harness({ initialPhone = '', editing = null }) {
      const [form, setForm] = useState({
        name: 'Apex Supermarket',
        code: 'CUST-001',
        contactPerson: 'Jane Doe',
        phone: initialPhone,
        phoneCountry: 'LK',
        email: 'jane@apex.com',
        creditLimit: '50000',
        address: '123 Market Street, Colombo',
      });
      return React.createElement(Editor, {
        form,
        setForm,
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

    // 4. Check summary card shows phone
    const summaryCard = host.querySelector('.allocation-receipt');
    assert.ok(summaryCard, 'Summary card exists');
    assert.ok(summaryCard.textContent.includes('+94 719876543'), 'Summary card renders normalized +94 phone number');
    assert.ok(!Array.from(summaryCard.querySelectorAll('dt')).some(label => label.textContent === 'Status'), 'New customer summary hides Status');
    await act(async () => root.render(React.createElement(Harness, {editing: {id: 1, isActive: true}})));
    assert.ok(Array.from(host.querySelector('[aria-label="Customer summary"]').querySelectorAll('dt')).some(label => label.textContent === 'Status'), 'Edit customer summary keeps Status');


  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});
