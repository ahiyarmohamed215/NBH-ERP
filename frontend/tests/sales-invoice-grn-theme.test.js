import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('sales invoice tab uses GRN style theme with payment methods, date range picker, and action icons', async () => {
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
      data: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: ['SALES_VIEW', 'SALES_EDIT'] },
    });

    const sampleInvoices = [
      {
        id: 101,
        invoiceNumber: 'INV-2026-0001',
        customerName: 'Customer One',
        customerId: 1,
        invoiceDate: '2026-10-18T10:00:00',
        paymentMethod: '',
        cashDiscountAmount: 100,
        paymentType: 'CASH',
        netTotal: 5000,
        paidAmount: 5000,
        balanceAmount: 0,
        status: 'PAID',
        paymentStatus: 'PAID',
        deliveryStatus: 'DELIVERED',
        items: [{ id: 1, code: 'SKU-1', name: 'Widget 1', quantity: 2, unitPrice: 2500, totalPrice: 5000 }],
      },
      {
        id: 102,
        invoiceNumber: 'INV-2026-0002',
        customerName: 'Customer Two',
        customerId: 2,
        invoiceDate: '2026-10-19T11:00:00',
        paymentMethod: 'Card',
        notes: 'Held bills: OH-001, OH-002\nHandle with care',
        paymentType: 'CARD',
        netTotal: 3000,
        paidAmount: 0,
        balanceAmount: 3000,
        status: 'COMPLETED',
        paymentStatus: 'PENDING',
        deliveryStatus: 'PENDING',
        items: [{ id: 2, code: 'SKU-2', name: 'Widget 2', quantity: 1, unitPrice: 3000, totalPrice: 3000 }],
      },
    ];

    apis.salesApi.search = async () => ({ data: { content: sampleInvoices } });
    apis.salesApi.getById = async (id) => ({
      data: sampleInvoices.find((inv) => inv.id === Number(id)) || sampleInvoices[0],
    });

    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');
    const { default: InvoicingHub } = await server.ssrLoadModule('/src/views/InvoicingHub.jsx');

    await act(async () =>
      root.render(
        React.createElement(
          AuthProvider,
          null,
          React.createElement(
            ToastProvider,
            null,
            React.createElement(InvoicingHub, { activeSubTab: 'sales' })
          )
        )
      )
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));

    // 1. Verify Search input placeholder
    const searchInput = host.querySelector('input[placeholder="Search by invoice number, customer..."]');
    assert.ok(searchInput, 'Search input with GRN-style placeholder should be present');

    // 2. Verify Payment Types ("All Types") is removed
    const allSelects = [...host.querySelectorAll('select')];
    const hasAllTypes = allSelects.some((s) => [...s.options].some((o) => o.text === 'All Types' || o.value === 'Full Payment'));
    assert.equal(hasAllTypes, false, 'Payment Types (All Types, Full Payment) must be removed');

    const openFilters=async()=>{if(!document.querySelector('[aria-label="Invoice filters panel"]'))await act(async()=>host.querySelector('[aria-label="Invoice filters"]').click());};
    const doneFilters=async()=>{const done=[...document.querySelectorAll('[aria-label="Invoice filters panel"] button')].find(button=>button.textContent.trim()==='Done');if(done)await act(async()=>done.click());};
    assert.equal(host.querySelector('[aria-label="Invoice payment method"]'),null,'Individual filters stay out of the toolbar');
    assert.equal(host.querySelector('[aria-label="Invoice filters"]').getAttribute('aria-expanded'),'false');
    await openFilters();
    // 3. Compact dropdowns share the panel; Invoice Status stays in the toolbar
    const paymentMethodBtn = document.querySelector('[role="combobox"][aria-label="Invoice payment method"]');
    assert.equal(paymentMethodBtn, null, 'Payment Methods filter button must not be present in GRN style');

    // 4. Verify Preset filter ("today", "this-week", "this-month") is removed
    const hasPresets = allSelects.some((s) => [...s.options].some((o) => o.text === 'Presets' || o.value === 'today'));
    assert.equal(hasPresets, false, 'Presets date filter must be removed');

    // 5. Verify DateRangePicker is present
    const datePickerButton = host.querySelector('.date-range-trigger');
    assert.ok(datePickerButton, 'DateRangePicker popup button must be present in GRN style');
    assert.equal(datePickerButton.getAttribute('aria-label'), 'Invoice date range');
    assert.equal(datePickerButton.textContent.trim(),'Date Range');

    // 6. Status dropdown shows the current selection
    const statusBtn = document.querySelector('[role="combobox"][aria-label="Invoice status"]');
    assert.ok(statusBtn, 'Status filter button must be present in GRN style');
    assert.ok(statusBtn.textContent.includes('All Statuses'));
    assert.ok(host.querySelector('.invoice-directory-toolbar [aria-label="Invoice status"]'));
    assert.equal(document.querySelector('[aria-label="Invoice filters panel"] [aria-label="Invoice status"]'),null);
    assert.equal(document.querySelectorAll('[aria-label="Invoice filters panel"] [role="combobox"]').length,2);
    await doneFilters();

    // 7. Verify Toolbar Print and Refresh icon buttons like GRN
    const printDirBtn = host.querySelector('button[aria-label="Print Sales Invoices Directory (A4)"]');
    assert.ok(printDirBtn, 'Toolbar print directory A4 button must be present');

    const refreshBtn = host.querySelector('button[aria-label="Refresh invoice records"]');
    assert.ok(refreshBtn, 'Toolbar refresh records icon button must be present');

    // 8. Keep payment amounts and method in the popup, with status in the table
    const tableHeadings = [...host.querySelectorAll('thead th.erp-table-heading')].map((th) => th.textContent.trim());
    assert.ok(tableHeadings.includes('INVOICE #'));
    assert.ok(tableHeadings.includes('CUSTOMER'));
    assert.ok(tableHeadings.includes('DATE'));
    assert.ok(!tableHeadings.includes('PAYMENT METHOD'), 'PAYMENT METHOD heading must not be in the table');
    assert.ok(!tableHeadings.includes('PAYMENT TYPE'), 'PAYMENT TYPE heading must not be in the table');
    assert.ok(tableHeadings.includes('VALUES') || tableHeadings.includes('TOTAL'), 'Heading VALUES or TOTAL must be present');
    assert.ok(!tableHeadings.includes('PAID'));
    assert.ok(!tableHeadings.includes('BALANCE'));
    assert.ok(tableHeadings.includes('STATUS'));
    assert.ok(tableHeadings.includes('DELIVERY'));
    assert.ok(tableHeadings.includes('ACTIONS'));

    // 9. Verify Rows and Action icons in GRN theme
    const rows = host.querySelectorAll('tbody tr');
    assert.equal(rows.length, 2, 'Should display 2 invoice rows');
    assert.ok(rows[0].textContent.includes('INV-2026-0002'),'Newest invoice appears first');
    const valueCell = rows[0].querySelector('td.onhold-bill-total');
    assert.ok(valueCell, 'Invoice row must have onhold-bill-total value cell');
    assert.ok(valueCell.classList.contains('onhold-money'), 'Invoice value cell must have onhold-money class');
    const unpaid=[...rows].find(row=>row.textContent.includes('INV-2026-0002'));assert.equal(unpaid.querySelector('[data-status="PENDING"]').textContent.trim(),'PENDING');assert.ok(!unpaid.textContent.includes('PAYMENT PENDING'));assert.ok(unpaid.querySelector('[data-status="PENDING"]'));assert.ok(!unpaid.textContent.includes('COMPLETED'));assert.ok(unpaid.querySelector('[data-status="CREATED"]'));assert.ok(tableHeadings.includes('PAYMENT'));

    const firstRowActions = rows[0].querySelectorAll('.erp-table-icon-action');
    assert.equal(firstRowActions.length,2,'Only Edit and Print remain in the actions');
    assert.equal(rows[0].querySelector('button[aria-label="View Invoice"]'),null);
    assert.ok(rows[0].querySelector('button[aria-label="Edit Invoice"]'), 'Edit Invoice action button present');
    assert.ok(rows[0].querySelector('button[aria-label="Print Invoice"]'), 'Print Invoice PDF action button present');

    const printWindow=new Window();printWindow.focus=()=>{};printWindow.print=()=>{};window.open=()=>printWindow;
    await act(async()=>rows[0].click());
    const invoicePopup=host.querySelector('[aria-label="Invoice Details"]');assert.ok(invoicePopup);assert.equal(invoicePopup.querySelector('[data-status="INVOICE_CREATED"]'),null);assert.ok(invoicePopup.querySelector('[data-status="CREATED"]'));assert.equal(invoicePopup.querySelector('.invoice-popup-letterhead [data-status="PENDING"]'),null);assert.ok(invoicePopup.querySelector('.invoice-number-status [data-status="CREATED"]'));assert.ok(invoicePopup.querySelector('[aria-label="Close invoice details"]').classList.contains('purchase-inspection-close'));assert.match(invoicePopup.querySelector('.invoice-customer-heading').textContent,/Customer Two/);
    assert.match(invoicePopup.querySelector('.invoice-letterhead-brand').textContent,/NBH ENTERPRISE/);
    const numberLine=invoicePopup.querySelector('.invoice-number-status');
    assert.equal(numberLine.firstElementChild.getAttribute('aria-label'),'Invoice status');
    assert.equal(numberLine.lastElementChild.tagName,'H3');
    assert.equal(invoicePopup.querySelector('.invoice-header-summary svg'),null,'Invoice details use plain text without decorative icons');
    assert.equal(invoicePopup.querySelector('.invoice-customer-avatar'),null);

    assert.match(invoicePopup.querySelector('.invoice-letterhead-identity').textContent,/Sales Invoice.*INV-2026-0002/s);
    assert.ok(invoicePopup.querySelector('.invoice-popup-header-block [aria-label="Customer and invoice details"]'));
    assert.ok(invoicePopup.querySelector('.invoice-letterhead-identity time').textContent,'The date and time stay visible once in the letterhead');

    const paymentDetails=invoicePopup.querySelector('[aria-label="Customer and invoice details"]');
    assert.equal(paymentDetails.querySelector('.invoice-payment-method').textContent,'Card');
    assert.equal(paymentDetails.querySelector('.invoice-balance-amount').textContent,'LKR 3,000.00');
    assert.match(paymentDetails.querySelector('[aria-label="Onhold Bills"]').textContent,/OH-001.*OH-002/);
    assert.equal(invoicePopup.querySelector('.invoice-document-notes p').textContent,'Handle with care');
    assert.ok(paymentDetails.querySelector('[aria-label="Invoice Details"]').textContent.includes('OH-001'));
    assert.ok(paymentDetails.querySelector('[aria-label="Payment Details"]').textContent.includes('LKR 3,000.00'));

    assert.ok(!invoicePopup.textContent.includes('PAYMENT PENDING'));
    await act(async()=>host.querySelector('[title="Print invoice"]').click());
    assert.match(printWindow.document.body.textContent,/NBH ENTERPRISE/);assert.match(printWindow.document.body.textContent,/INV-2026-0002/,'Printing fresh numeric invoice IDs works');
    assert.match(printWindow.document.body.textContent,/Overall Packing Count/);assert.ok(!printWindow.document.body.textContent.includes('Amount Settled'));
    const cancel=[...invoicePopup.querySelectorAll('button')].find(button=>button.textContent.trim()==='Cancel Invoice');assert.ok(cancel);
    await act(async()=>cancel.click());
    const transition=document.querySelector('[aria-label="Change Invoice status"]');assert.ok(transition);
    assert.match(transition.querySelector('[aria-label="Status transition"]').textContent,/CREATED.*CANCELLED/i);assert.doesNotMatch(transition.textContent,/COMPLETED|VOIDED/);
    await act(async()=>transition.querySelector('[aria-label="Close status change"]').click());
    await printWindow.happyDOM.close();
    await act(async()=>invoicePopup.querySelector('[aria-label="Close invoice details"]').click());

    // 10. Choose a filter from the compact panel
    await act(async () => {
      host.querySelector('[aria-label="Invoice filters"]').click();
    });

    await act(async()=>document.querySelector('[role="combobox"][aria-label="Invoice payment status"]').click());
    const pendingOption = [...document.querySelectorAll('[role="option"]')].find(
      (opt) => opt.getAttribute('data-value') === 'PENDING'
    );
    assert.ok(pendingOption, 'Pending option must be selectable in Payment Status');
    await act(async () => {
      pendingOption.click();
    });
    await doneFilters();
    assert.match(host.querySelector('[aria-label="Invoice filters"]').textContent,/Filters1/);
    assert.ok(host.querySelector('[aria-label="Remove Payment Status: Pending filter"]'));

    const filteredRows = host.querySelectorAll('tbody tr');
    assert.equal(filteredRows.length, 1, 'Only Pending invoice should remain');
    assert.ok(filteredRows[0].textContent.includes('INV-2026-0002'));
    assert.ok(filteredRows[0].textContent.includes('Customer Two'));

    // 11. Verify Reset button appears and resets filters
    const resetBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.trim()==='Clear All');
    assert.ok(resetBtn, 'Reset button should appear when filter is active');
    await act(async () => {
      resetBtn.click();
    });

    await openFilters();await act(async()=>document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true})));assert.equal(document.querySelector('[aria-label="Invoice filters panel"]'),null);assert.equal(document.activeElement,host.querySelector('[aria-label="Invoice filters"]'));
    const resetRows = host.querySelectorAll('tbody tr');
    assert.equal(resetRows.length, 2, 'All 2 invoices should be shown after reset');
    const choose=async(label,value)=>{if(label!=='Invoice status')await openFilters();await act(async()=>document.querySelector(`[role="combobox"][aria-label="${label}"]`).click());await act(async()=>document.querySelector(`[role="option"][data-value="${value}"]`).click());await doneFilters();};
    await choose('Invoice delivery status','PENDING');assert.equal(host.querySelectorAll('tbody tr').length,1);assert.match(host.querySelector('tbody').textContent,/INV-2026-0002/);
    await choose('Invoice delivery status','DELIVERED');assert.equal(host.querySelectorAll('tbody tr').length,1);assert.match(host.querySelector('tbody').textContent,/INV-2026-0001/);
    await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent.trim()==='Clear All').click());assert.equal(host.querySelector('[aria-label="Active invoice filters"]'),null);
    await choose('Invoice status','CREATED');assert.equal(host.querySelectorAll('tbody tr').length,2,'Created includes both paid and unpaid invoices');
    await choose('Invoice payment status','PENDING');assert.equal(host.querySelectorAll('tbody tr').length,1);assert.match(host.querySelector('tbody').textContent,/INV-2026-0002/);
    assert.match(host.querySelector('[aria-label="Invoice filters"]').textContent,/Filters1/);
    await act(async()=>host.querySelector('[aria-label="Remove Invoice Status: Created filter"]').click());
    assert.ok(host.querySelector('[aria-label="Remove Payment Status: Pending filter"]'));assert.match(host.querySelector('[aria-label="Invoice filters"]').textContent,/Filters1/);

    await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent.trim()==='Clear All').click());assert.equal(host.querySelector('[aria-label="Active invoice filters"]'),null);
    await choose('Invoice status','CANCELLED');assert.ok(!host.querySelector('tbody').textContent.includes('INV-2026-0001'));assert.match(host.querySelector('.sales-table-empty').textContent,/No Invoices Match Your Filters/);assert.ok(host.querySelector('table.sales-table-is-empty'));
    await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent.trim()==='Clear All').click());
    sampleInvoices.push({...sampleInvoices[0],id:103,invoiceNumber:'INV-PICKUP',deliveryType:'PICKUP',deliveryTripStatus:'DELIVERED'},{...sampleInvoices[1],id:104,invoiceNumber:'INV-SCHEDULED',deliveryStatus:'OUT_FOR_DELIVERY',deliveryTripStatus:'SCHEDULED'});
    await act(async()=>host.querySelector('[aria-label="Refresh invoice records"]').click());
    await choose('Invoice delivery status','PICKUP');assert.equal(host.querySelectorAll('tbody tr').length,1);assert.match(host.querySelector('tbody').textContent,/INV-PICKUP/);
    await choose('Invoice delivery status','SCHEDULED');assert.equal(host.querySelectorAll('tbody tr').length,1);assert.match(host.querySelector('tbody').textContent,/INV-SCHEDULED/);
    await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent.trim()==='Clear All').click());assert.equal(host.querySelectorAll('tbody tr').length,4);
    const createInvoice=host.querySelector('.invoice-directory-toolbar .invoice-toolbar-create');assert.ok(createInvoice.previousElementSibling.contains(searchInput),'Create Invoice sits immediately beside Search');assert.equal(createInvoice.textContent.trim(),'New Invoice');assert.ok(createInvoice.querySelector('.lucide-plus'));assert.ok(createInvoice.classList.contains('erp-button-primary'));
    await act(async()=>createInvoice.click());
    assert.ok(host.querySelector('.onhold-invoice-workspace'),'Invoice-page shortcut opens the existing reviewed-bill workspace immediately');
    assert.ok(host.querySelector('.onhold-invoice-focus'));
    await act(async()=>host.querySelector('[aria-label="Close create invoice"]').click());
    assert.equal(host.querySelector('.onhold-invoice-workspace'),null);
    await act(async()=>[...host.querySelectorAll('.erp-tabs button')].find(button=>button.textContent.trim()==='Sales Invoices').click());
    assert.ok(host.querySelector('.invoice-directory-toolbar .invoice-toolbar-create'));
    await act(async()=>[...host.querySelectorAll('.erp-tabs button')].find(button=>button.textContent.trim()==='Sales Returns').click());
    assert.ok([...host.querySelectorAll('.erp-page-header button')].some(button=>button.textContent.trim()==='Open POS'),'Open POS occupies the Sales Returns page-header action');
    assert.match(host.querySelector('.sales-table-empty').textContent,/No Sales Returns Found.*New Sales Return/s);
    const newReturn=host.querySelector('.delivery-list-toolbar .sales-return-create');assert.ok(newReturn);assert.ok(newReturn.previousElementSibling.querySelector('[aria-label="Search Sales Returns"]'),'New Sales Return sits beside Search');
    assert.equal(host.querySelectorAll('.sales-return-create').length,1);assert.equal(host.querySelector('[aria-label="Sales Return date range"]').textContent.trim(),'Date Range');
    await act(async()=>newReturn.click());assert.ok(host.querySelector('[aria-label="New sales return"]'));assert.equal(host.querySelector('.sales-return-focus').getAttribute('data-focused'),'true','Sales Return uses the same focused page padding as GRN');
    await act(async()=>host.querySelector('[aria-label="Close sales return editor"]').click());assert.ok(host.querySelector('.delivery-list-toolbar .sales-return-create'));assert.equal(host.querySelector('.sales-return-focus'),null);




  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) {
      delete globalThis[key];
    }
  }
});
