import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('Warehouse contact number matches register page phone input behavior and styling', async () => {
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
    const { default: MasterWorkspace } = await server.ssrLoadModule('/src/components/MasterWorkspace.jsx');

    let formState = {
      code: 'WH-01',
      name: 'Main Distribution Warehouse',
      contactNumber: '',
      address: '100 Industrial Road',
      remarks: '',
    };
    let savedData = null;

    function TestWrapper() {
      const [form, setForm] = React.useState(formState);
      return React.createElement(MasterWorkspace, {
        type: 'warehouses',
        form,
        setForm: (updater) => {
          setForm((prev) => {
            const next = typeof updater === 'function' ? updater(prev) : updater;
            formState = next;
            return next;
          });
        },
        editing: false,
        saving: false,
        onClose: () => {},
        onSave: (e) => { savedData = formState; },
      });
    }

    await act(async () => {
      root.render(React.createElement(TestWrapper));
    });

    // 1. Verify country code prefix +94 and Phone icon exist
    const prefix = host.querySelector('.warehouse-phone-prefix');
    assert.ok(prefix, 'Warehouse phone prefix exists');
    assert.ok(prefix.textContent.includes('+94'), 'Prefix displays +94 country code');
    const phoneIcon = prefix.querySelector('svg');
    assert.ok(phoneIcon, 'Prefix renders phone icon');

    // 2. Verify contact number input attributes matching register page
    const input = host.querySelector('input[name="contactNumber"]');
    assert.ok(input, 'Contact number input exists');
    assert.equal(input.maxLength, 9, 'Max length is capped at 9 digits after +94');
    assert.equal(input.inputMode, 'numeric', 'Input mode is numeric');
    assert.equal(input.placeholder, '771234567', 'Placeholder guides 9-digit format');

    const fill = async (val) => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, val);
      await act(async () => {
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    };

    // 3. Typing only allows digits and caps at 9 digits
    await fill('0771234567');
    assert.equal(formState.contactNumber, '771234567', 'Leading 0 is stripped and caps at 9 digits');
    assert.equal(input.value, '771234567', 'Input displays 9 digits');

    // 4. Letters are rejected, keeping previous valid input
    await fill('77abc1234');
    assert.equal(formState.contactNumber, '771234567', 'Letters are rejected, keeping previous valid value');

    // 5. Pasting cleans Sri Lanka prefixes (+94, dashes, spaces) and caps at 9 digits
    const pasteEvent = new window.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: () => '+94 77 123 4567' },
    });
    await act(async () => {
      input.dispatchEvent(pasteEvent);
    });
    assert.equal(pasteEvent.defaultPrevented, true, 'Paste event default is handled');
    assert.equal(formState.contactNumber, '771234567', 'Pasted number cleaned to 9 digits');

    // 6. Summary review card displays formatted contact number
    const summaryCard = host.querySelector('[aria-label="Warehouse summary"]');
    assert.ok(summaryCard, 'Summary card exists');
    assert.ok(summaryCard.textContent.includes('+94 771234567'), 'Summary shows formatted +94 771234567');

    // 7. Submitting passes valid contact number
    const formEl = host.querySelector('form');
    await act(async () => {
      formEl.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
    assert.ok(savedData, 'Form successfully submitted');
    assert.equal(savedData.contactNumber, '771234567', 'Saved contact number has 9 digits');
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.localStorage;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  }
});
