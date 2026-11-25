import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';
import { phoneError, normalizePhone } from '../src/utils/purchasingValidation.js';

test('phoneError correctly validates Sri Lankan numbers and provides clear guidance', () => {
  // Valid Sri Lankan phone numbers: 10 digits (077...) or 9 digits (77...)
  assert.equal(phoneError('0771234567', 'LK'), '');
  assert.equal(phoneError('771234567', 'LK'), '');
  assert.equal(phoneError('+94 77 123 4567', 'LK'), '');
  assert.equal(phoneError('0112345678', 'LK'), '');

  // Invalid numbers for LK
  assert.match(phoneError('12345', 'LK'), /10-digit Sri Lankan phone number/);
  assert.match(phoneError('1234567890', 'LK'), /10-digit Sri Lankan phone number/);
  assert.match(phoneError('07712345', 'LK'), /10-digit Sri Lankan phone number/);

  // Normalization converts both 10-digit and 9-digit to canonical +94 format
  assert.equal(normalizePhone('0771234567', 'LK'), '+94771234567');
  assert.equal(normalizePhone('771234567', 'LK'), '+94771234567');
  assert.equal(normalizePhone('+94 77 123 4567', 'LK'), '+94771234567');
});

test('InternationalPhoneInput displays country code, restricts to 10 digits for Sri Lanka, and handles input/paste', async () => {
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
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
    const { default: InternationalPhoneInput } = await server.ssrLoadModule('/src/components/InternationalPhoneInput.jsx');

    let phoneValue = '';
    let countryValue = 'LK';

    const renderComponent = async (props = {}) => {
      await act(async () => {
        root.render(
          React.createElement(InternationalPhoneInput, {
            value: phoneValue,
            country: countryValue,
            onChange: (val) => { phoneValue = val; },
            onCountryChange: (val) => { countryValue = val; },
            ...props,
          })
        );
      });
    };

    await renderComponent();

    // 1. Verify country code button shows +94 with Phone icon
    const countryTrigger = host.querySelector('.supplier-phone-input .modern-select-field');
    assert.ok(countryTrigger, 'Country select trigger exists');
    assert.ok(countryTrigger.textContent.includes('+94'), 'Shows calling code +94');
    const phoneIcon = countryTrigger.querySelector('svg');
    assert.ok(phoneIcon, 'Phone icon is rendered in country code button');

    // 2. Verify input attributes for Sri Lanka
    const input = host.querySelector('input[name="phone"]');
    assert.ok(input, 'Phone input field exists');
    assert.equal(input.maxLength, 10, 'Max length is capped at 10 digits for Sri Lanka');
    assert.equal(input.inputMode, 'numeric', 'Input mode is numeric for ease of use');
    assert.match(input.placeholder, /0771234567/, 'Placeholder guides user on format');

    const fill = async (val) => {
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, val);
      await act(async () => {
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    };

    // 3. Typing only allows digits and caps at 10 digits
    await fill('077123456789'); // 12 digits
    assert.equal(phoneValue, '0771234567', 'Input is capped at 10 digits');

    // 4. Letters are stripped out
    await fill('077abc1234');
    assert.equal(phoneValue, '0771234', 'Letters are stripped from phone number input');

    // 5. Pasting cleans Sri Lanka prefixes (+94, dashes, spaces) and caps at 10 digits
    const pasteEvent = new window.Event('paste', { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, 'clipboardData', {
      value: { getData: () => '+94 77 123 4567' },
    });
    await act(async () => {
      input.dispatchEvent(pasteEvent);
    });
    assert.equal(pasteEvent.defaultPrevented, true, 'Paste event default is handled');
    assert.equal(phoneValue, '771234567', 'Pasted Sri Lankan phone number is cleaned of prefix and spaces');

    // 6. Existing canonical value +94771234567 displays national digits without repeating +94
    phoneValue = '+94771234567';
    await renderComponent();
    assert.equal(input.value, '771234567', 'Canonical database phone +94771234567 displays as 771234567');

    // 7. Changing country changes calling code and max length
    countryValue = 'US';
    phoneValue = '';
    await renderComponent();
    assert.ok(countryTrigger.textContent.includes('+1'), 'Calling code updates to +1 for US');
    assert.equal(input.maxLength, 15, 'Max length expands for international format');
  } finally {
    await server.close();
  }
});

test('EmployeeEditorModal integrates InternationalPhoneInput, restricts to 10 digits for LK, and validates', async () => {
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
    const { default: EmployeeEditorModal } = await server.ssrLoadModule('/src/components/EmployeeEditorModal.jsx');

    let submittedData = null;

    function TestWrapper() {
      const [form, setForm] = React.useState({
        fullName: 'John Doe',
        username: 'john.doe',
        email: 'john@example.com',
        phone: '',
        phoneCountry: 'LK',
        password: 'password123',
        employeeType: 'Full-time',
        roles: ['ROLE_STAFF'],
      });
      return React.createElement(EmployeeEditorModal, {
        form,
        setForm,
        editing: false,
        saving: false,
        roles: [{ id: 1, name: 'ROLE_STAFF', status: 'ACTIVE' }],
        onClose: () => {},
        onSubmit: () => { submittedData = form; },
      });
    }

    await act(async () => {
      root.render(React.createElement(TestWrapper));
    });

    const phoneInput = host.querySelector('input[name="phone"]');
    assert.ok(phoneInput, 'Contact number input exists in EmployeeEditorModal');
    assert.equal(phoneInput.maxLength, 9, 'Contact number input has maxLength=9 for LK');
    assert.equal(phoneInput.inputMode, 'numeric', 'Contact number input has numeric input mode');

    const countryTrigger = host.querySelector('.employee-phone-prefix') || host.querySelector('.supplier-phone-input .modern-select-field');
    assert.ok(countryTrigger.textContent.includes('+94'), 'Shows Sri Lanka calling code +94 by default');

    // Type valid Sri Lankan phone number
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(phoneInput, '771234567');
    await act(async () => {
      phoneInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });

    // Submit form
    const formEl = host.querySelector('form');
    await act(async () => {
      formEl.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });
    assert.ok(submittedData, 'Form successfully submitted with valid phone number');
    assert.equal(submittedData.phone, '771234567');
  } finally {
    await server.close();
  }
});
