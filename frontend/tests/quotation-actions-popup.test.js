import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('quotation actions table has only edit and print icons; details popup matches GRN look without convert button; workstation has clean discount label and valid date styling', async () => {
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
      data: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: ['SALES_CREATE', 'QUOTATION_MANAGE', 'SALES_VIEW'] },
    });

    const sampleQuotations = [
      {
        id: 101,
        quotationNumber: 'QT-2026-0001',
        quotationNo: 'QT-2026-0001',
        customerName: 'Apex Motors Ltd',
        customerId: 1,
        customerPhone: '0771234567',
        customerEmail: 'info@apex.com',
        quotationDate: '2026-10-20',
        validUntil: '2026-11-20',
        subtotal: 9000,
        discountAmount: 500,
        taxAmount: 0,
        totalAmount: 8500,
        status: 'PENDING',
        notes: '30 days warranty included',
        items: [
          { id: 1, productId: 10, productSku: 'BDR-100', productName: 'Brake Disc Rotor', quantity: 2, unitPrice: 4500, discountRate: 5.56, discountAmount: 500, totalPrice: 8500 },
        ],
      },
    ];

    apis.quotationApi.search = async () => ({ data: { content: sampleQuotations } });
    apis.quotationApi.getById = async (id) => ({
      data: sampleQuotations.find((q) => q.id === Number(id)) || sampleQuotations[0],
    });

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: QuotationView } = await server.ssrLoadModule('/src/views/QuotationView.jsx');

    await act(async () =>
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            ToastProvider,
            null,
            React.createElement(QuotationView, {})
          )
        )
      )
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve, 80)));

    // 0. Verify Directory table column order matches:
    // QUOTATION NUMBER, CUSTOMER, PRODUCTS, VALUES, DATE, VALID UNTIL, STATUS, ACTIONS
    const headings = [...host.querySelectorAll('th.erp-table-heading')].map((th) => th.textContent.trim());
    assert.deepEqual(headings, [
      'QUOTATION NUMBER',
      'CUSTOMER',
      'PRODUCTS',
      'VALUES',
      'DATE',
      'VALID UNTIL',
      'STATUS',
      'ACTIONS',
    ]);

    // Verify products cell is styled like onhold bill products (right-aligned number)
    const productCell = host.querySelector('tbody tr td:nth-child(3)');
    assert.ok(productCell.classList.contains('onhold-money'), 'Products cell should have onhold-money class');
    assert.equal(productCell.textContent.trim(), '1', 'Products cell should show number without items text');

    // Verify values cell is styled like onhold bill values (right-aligned number with onhold-money onhold-bill-total)
    const valueCell = host.querySelector('tbody tr td:nth-child(4)');
    assert.ok(valueCell.classList.contains('onhold-money'), 'Values cell should have onhold-money class');
    assert.ok(valueCell.classList.contains('onhold-bill-total'), 'Values cell should have onhold-bill-total class');
    assert.ok(valueCell.textContent.includes('8,500.00'), 'Values cell should format currency with 2 decimals');

    // 1. Verify Actions column buttons
    const actionCell = host.querySelector('td.erp-table-actions');
    assert.ok(actionCell, 'Action cell must be rendered');

    const actionButtons = actionCell.querySelectorAll('button');
    assert.equal(actionButtons.length, 2, 'Action cell must contain exactly 2 buttons (Edit and Print)');

    const titles = [...actionButtons].map((b) => b.getAttribute('title') || b.getAttribute('aria-label'));
    assert.ok(titles.includes('Edit quotation'), 'Edit button must be present');
    assert.ok(titles.includes('Print quotation PDF'), 'Print button must be present');
    assert.ok(!titles.some((t) => /inspect/i.test(t)), 'Eye (inspect) icon must be removed');
    assert.ok(!titles.some((t) => /invoice/i.test(t)), 'Convert to invoice icon must be removed');
    assert.ok(!titles.some((t) => /cancel/i.test(t)), 'Cancel icon must be removed from table actions');

    // 2. Verify row click opens the Quotation inspection modal (GRN style)
    const firstRow = host.querySelector('tbody tr');
    assert.ok(firstRow, 'Table row must be present');
    await act(async () => firstRow.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    const modal = host.querySelector('.purchase-inspection.quotation-inspection');
    assert.ok(modal, 'Quotation inspection modal with .quotation-inspection class must open');

    // 3. Verify modal actions do NOT have Convert to Invoice
    const modalButtons = [...modal.querySelectorAll('button')];
    const convertBtn = modalButtons.find((b) => /convert/i.test(b.textContent));
    assert.equal(convertBtn, undefined, 'Convert to invoice button must be completely removed from modal');

    // 4. Verify modal has Edit Quotation and Cancel Quotation actions
    const editModalBtn = modalButtons.find((b) => b.textContent.includes('Edit Quotation'));
    assert.ok(editModalBtn, 'Edit Quotation button must be present in modal');

    const cancelModalBtn = modalButtons.find((b) => b.textContent.includes('Cancel Quotation'));
    assert.ok(cancelModalBtn, 'Cancel Quotation button must be present in modal');

    // 5. Verify GRN-style structure
    const detailsCard = modal.querySelector('.purchase-inspection-details-card');
    assert.ok(detailsCard, 'Details card must be present');
    assert.ok(modal.textContent.includes('Customer name'), 'Customer name detail must be present');
    assert.ok(modal.textContent.includes('Apex Motors Ltd'), 'Customer name value must match');
    assert.ok(modal.textContent.includes('Quotation date'), 'Quotation date must be present');
    assert.ok(modal.textContent.includes('Valid until'), 'Valid until must be present');
    assert.ok(modal.textContent.includes('Remarks'), 'Remarks must be present');

    const toolbar = modal.querySelector('.purchase-inspection-table-toolbar');
    assert.ok(toolbar, 'Table toolbar with search and print must be present');

    // Close modal
    const closeBtn = modal.querySelector('button.purchase-inspection-close');
    if (closeBtn) {
      await act(async () => closeBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
      await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    }

    // 6. Test "+ New Quotation" opens workstation and check valid date & discount label
    const newQuotationBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('New Quotation'));
    assert.ok(newQuotationBtn, 'New Quotation button must be present');
    await act(async () => newQuotationBtn.dispatchEvent(new window.MouseEvent('click', { bubbles: true })));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    const workstation = host.querySelector('.quotation-page.grn-page');
    assert.ok(workstation, 'Workstation must be open');

    // Check discount label: must NOT contain '(Max 20%)', should be 'Discount %'
    const labels = [...workstation.querySelectorAll('label')].map((l) => l.textContent.trim());
    const discountLabel = labels.find((l) => l.includes('Discount %'));
    assert.ok(discountLabel, 'Discount % label must be present');
    assert.ok(!discountLabel.includes('(Max 20%)'), 'Discount label must not contain "(Max 20%)"');

    // Check valid until date picker container
    const validityCol = workstation.querySelector('.quotation-validity-col');
    assert.ok(validityCol, 'Quotation validity column must be present');
    const validityTrigger = validityCol.querySelector('.date-picker-trigger');
    assert.ok(validityTrigger, 'Validity date picker trigger button must be present');

    // 7. Test Save Draft requires filling at least one textfield
    const saveDraftBtn = [...workstation.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Save Draft');
    assert.ok(saveDraftBtn, 'Save Draft button must be present');
    assert.equal(saveDraftBtn.disabled, true, 'Save Draft button must be disabled when all text fields are empty');

    // Type into notes textarea
    const notesTextarea = workstation.querySelector('textarea');
    assert.ok(notesTextarea, 'Notes textarea must be present');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(notesTextarea, 'Preliminary project discussion');
      notesTextarea.dispatchEvent(new window.Event('input', { bubbles: true }));
      notesTextarea.dispatchEvent(new window.Event('change', { bubbles: true }));
    });

    assert.equal(saveDraftBtn.disabled, false, 'Save Draft button must be enabled once a textfield has input');

    // Clear notes textarea
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(notesTextarea, '');
      notesTextarea.dispatchEvent(new window.Event('input', { bubbles: true }));
      notesTextarea.dispatchEvent(new window.Event('change', { bubbles: true }));
    });

    assert.equal(saveDraftBtn.disabled, true, 'Save Draft button must be disabled again when textfield is cleared');
  } finally {
    await act(async () => root.unmount());
    await server.close();
  }
});
