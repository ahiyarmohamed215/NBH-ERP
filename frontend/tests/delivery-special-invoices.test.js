import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('delivery workspace removes select-all button, provides Urgent Invoices modal, marks special invoices prominently, and passes specialInvoiceIds', async () => {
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
      data: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: ['DELIVERY_VIEW', 'DELIVERY_MANAGE'] }
    });

    const { default: DeliveryWorkspace } = await server.ssrLoadModule('/src/components/DeliveryWorkspace.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');

    const pendingInvoices = [
      { id: 101, invoiceNumber: 'INV-101', customerId: 1, customerName: 'Alpha Store', customerCode: 'C-01', netTotal: 5000, customerAddress: 'Route A Road' },
      { id: 102, invoiceNumber: 'INV-102', customerId: 1, customerName: 'Alpha Store', customerCode: 'C-01', netTotal: 7500, customerAddress: 'Route A Road' },
      { id: 201, invoiceNumber: 'INV-201', customerId: 99, customerName: 'Urgent Client', customerCode: 'C-99', netTotal: 12000, customerAddress: 'Downtown Express' },
    ];

    let savedPayload = null;
    let workspaceForm = {
      routeId: '1',
      vehicleId: '10',
      driverId: '2',
      assistantStaffId: '3',
      scheduledDate: '2099-12-10',
      plannedDeparture: '2099-12-10T08:00',
      plannedArrival: '2099-12-10T14:00',
      notes: '',
      selectedInvoiceIds: [101],
      specialInvoiceIds: [],
    };

    await act(async () => {
      root.render(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(DeliveryWorkspace, {
            open: true,
            onClose: () => {},
            warehouses: [{ id: 1, name: 'Main Depot' }],
            routes: [{ id: 1, routeName: 'Route 1 - Urban', customerIds: ['1'] }],
            vehicles: [{ id: 10, vehicleNumber: 'WP-CAB-1234', status: 'AVAILABLE' }],
            employees: [
              { id: 2, fullName: 'John Driver' },
              { id: 3, fullName: 'Sam Assistant' },
            ],
            customers: [{ id: 1, name: 'Alpha Store', routeId: 1 }],
            invoices: pendingInvoices,
            form: workspaceForm,
            setForm: (update) => {
              if (typeof update === 'function') workspaceForm = update(workspaceForm);
              else workspaceForm = { ...workspaceForm, ...update };
            },
            busy: false,
            onSave: async (event, opts) => {
              savedPayload = opts;
            },
          })
        )
      );
    });

    // 1. Verify that "Select all" button is completely removed
    const selectAllBtn = Array.from(host.querySelectorAll('button')).find(
      b => /select all|deselect all/i.test(b.textContent.trim())
    );
    assert.equal(selectAllBtn, undefined, 'Select all / Deselect all button must be removed from invoice toolbar');

    // 2. Verify that select all checkbox is removed from table header
    const tableHeaderCheckbox = host.querySelector('.delivery-items table thead input[type="checkbox"]');
    assert.equal(tableHeaderCheckbox, null, 'Select all checkbox must be removed from delivery table header');

    // 3. Verify that "Urgent Invoices" button exists
    const addSpecialBtn = host.querySelector('button[aria-label="Urgent Invoices"]');
    assert.ok(addSpecialBtn, 'Urgent Invoices button must exist in toolbar');
    assert.match(addSpecialBtn.textContent, /Urgent Invoices/);

    // 4. Click "Urgent Invoices" to open the modal
    await act(async () => {
      addSpecialBtn.click();
    });

    const modal = host.querySelector('[role="dialog"][aria-label="Add Urgent Invoices Modal"]');
    assert.ok(modal, 'Urgent Invoices Modal must open on button click');
    assert.match(modal.textContent, /Urgent Invoices/);

    // 5. Verify same-route invoices (INV-101, INV-102) are NOT shown in Urgent dropdown, only off-route INV-201
    const urgentSearch = modal.querySelector('input[aria-label="Search urgent invoices"]');
    const urgentAddBtn = modal.querySelector('button[aria-label="Add urgent invoice to table"]');
    assert.equal(urgentAddBtn.disabled, true, 'Modal Add to Table is disabled before selecting option');
    await act(async () => urgentSearch.click());
    const urgentOptions = [...modal.querySelectorAll('[aria-label="Urgent invoice search results"] [role="option"]')];
    const urgentOptionsText = urgentOptions.map(o => o.textContent).join(' ');
    assert.ok(urgentOptionsText.includes('INV-201'), 'Off-route invoice INV-201 must appear in Urgent dropdown');
    assert.doesNotMatch(urgentOptionsText, /INV-101|INV-102/, 'Same-route invoices must NOT appear in Urgent modal');

    await act(async () => urgentOptions.find(o => o.textContent.includes('INV-201')).click());
    assert.match(urgentSearch.value, /INV-201/, 'Selected urgent invoice appears in modal search bar');
    assert.equal(urgentAddBtn.disabled, false, 'Modal Add to Table enables after selecting option');
    await act(async () => urgentAddBtn.click());

    // Verify INV-201 added to Urgent modal table and footer shows Total on same line as Done (without extra bottom summary/count labels)
    assert.match(modal.querySelector('table').textContent, /INV-201/);
    assert.doesNotMatch(modal.textContent, /urgent invoices? added to this delivery|other-route available/i);
    assert.match(modal.querySelector('footer').textContent, /Total:\s*LKR\s*12,000\.00/);

    // 6. Close the modal
    const doneBtn = Array.from(modal.querySelectorAll('button')).find(b => b.textContent.trim() === 'Done');
    assert.ok(doneBtn, 'Done button must exist');
    await act(async () => {
      doneBtn.click();
    });

    // Re-render DeliveryWorkspace with the updated workspaceForm
    await act(async () => {
      root.render(
        React.createElement(
          ToastProvider,
          null,
          React.createElement(DeliveryWorkspace, {
            open: true,
            onClose: () => {},
            routes: [{ id: 1, routeName: 'Route 1 - Urban', customerIds: ['1'] }],
            vehicles: [{ id: 10, vehicleNumber: 'WP-CAB-1234', status: 'AVAILABLE' }],
            employees: [
              { id: 2, fullName: 'John Driver' },
              { id: 3, fullName: 'Sam Assistant' },
            ],
            customers: [{ id: 1, name: 'Alpha Store', routeId: 1 }],
            invoices: pendingInvoices,
            form: workspaceForm,
            setForm: (update) => {
              if (typeof update === 'function') workspaceForm = update(workspaceForm);
              else workspaceForm = { ...workspaceForm, ...update };
            },
            busy: false,
            onSave: async (event, opts) => {
              savedPayload = opts;
            },
          })
        )
      );
    });

    // 7. Verify main New Delivery table stays strictly for selected-route invoices (INV-201 urgent must NOT appear there), while main Search invoice only offers route INV-102
    const tableText = host.querySelector('.delivery-items table')?.textContent;
    assert.ok(tableText.includes('INV-101'), 'Selected route invoice INV-101 remains in the delivery items table');
    assert.doesNotMatch(tableText, /INV-201|Urgent Invoice/, 'Urgent invoice INV-201 must NOT be added to the New Delivery route table');
    assert.deepEqual(workspaceForm.selectedInvoiceIds, [101], 'selectedInvoiceIds stays route-only');
    await act(async () => host.querySelector('input[aria-label="Search delivery invoices"]').click());
    const mainSearchDropText = [...host.querySelectorAll('[aria-label="Invoice search results"] [role="option"]')].map(o => o.textContent).join(' ');
    assert.ok(mainSearchDropText.includes('INV-102'), 'Route invoice INV-102 appears in main invoice search');
    assert.doesNotMatch(mainSearchDropText, /INV-201/, 'Off-route urgent invoice does not appear in main invoice search');
    const urgentAddedLabel = host.querySelector('[aria-label="Urgent Invoices added label"]');
    assert.ok(urgentAddedLabel && urgentAddedLabel.tagName === 'SPAN', 'Urgent Invoices indicator renders as an inline label');
    assert.match(urgentAddedLabel.textContent, /1\s+invoice.*12,000\.00/);
    assert.match(host.querySelector('.grn-form-actions').textContent, /2\s+invoices selected.*1 route \+ 1 urgent.*17,000\.00/s);

    // 8. Submit form and verify specialInvoiceIds is sent in payload
    const form = host.querySelector('form.delivery-workspace');
    await act(async () => {
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    });

    assert.ok(savedPayload, 'onSave must have been triggered');
    assert.deepEqual(savedPayload.specialInvoiceIds, [201], 'specialInvoiceIds must contain [201]');
  } finally {
    await server.close();
  }
});
