import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';
import { readFile } from 'node:fs/promises';

test('delivery flow locks route after adding invoices, allows multi-warehouse invoices, shows loading sheet per warehouse/invoice, and prints invoices & loading sheet', async () => {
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
    const theme = document.createElement('style');
    theme.textContent = (await Promise.all([
      'style.css',
      'components/ErpDesignSystem.css',
      'components/ErpTables.css',
      'components/PurchaseInspectionModal.css',
      'views/DeliveryTheme.css',
    ].map(path => readFile(new URL('../src/' + path, import.meta.url), 'utf8')))).join('\n');
    document.head.append(theme);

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
      data: { username: 'admin', roles: ['ROLE_ADMIN'], permissions: ['DELIVERY_VIEW', 'DELIVERY_MANAGE'] },
    });

    const warehouses = [
      { id: 1, code: 'WH-01', name: 'Main Depot' },
      { id: 2, code: 'WH-02', name: 'Branch Depot' },
    ];
    const routes = [
      { id: 10, routeCode: 'R-10', routeName: 'North Route', area: 'North Zone', customerCount: 5, isActive: true, status: 'ACTIVE', customerIds: [1] },
      { id: 20, routeCode: 'R-20', routeName: 'South Route', area: 'South Zone', customerCount: 8, isActive: true, status: 'ACTIVE', customerIds: [2] },
    ];
    const customers = [
      { id: 1, customerCode: 'C-01', name: 'North Buyer', address: '10 North St', routeId: 10 },
      { id: 2, customerCode: 'C-02', name: 'South Buyer', address: '20 South Ave', routeId: 20 },
    ];
    const vehicles = [
      { id: 5, vehicleNumber: 'WP-TRK-005', model: 'Lorry', vehicleType: 'TRUCK', assignedStaffName: 'Kasun Driver', status: 'AVAILABLE', isActive: true },
    ];
    const employees = [
      { id: 11, fullName: 'Kasun Driver', employeeCode: 'EMP-11', isActive: true, approvalStatus: 'APPROVED' },
      { id: 12, fullName: 'Nimal Helper', employeeCode: 'EMP-12', isActive: true, approvalStatus: 'APPROVED' },
    ];

    const multiWhInvoice = {
      id: 701,
      publicId: 'inv-701',
      invoiceNumber: 'INV-2026-0701',
      customerId: 2,
      customerCode: 'C-02',
      customerName: 'South Buyer',
      customerAddress: '20 South Ave',
      customerDeliveryRouteId: 20,
      warehouseId: 1,
      warehouseName: 'Main Depot',
      netTotal: 15000,
      subtotal: 15000,
      invoiceDate: '2026-11-28',
      deliveryStatus: 'PENDING',
      packing: { boxes: 5, bags: 3, pBags: 1, others: 0, othersText: '' },
      items: [
        { id: 1, productSku: 'P-1', productName: 'Item A', warehouseId: 1, warehouseName: 'Main Depot', quantity: 2, unitPrice: 2500, totalPrice: 5000 },
        { id: 2, productSku: 'P-2', productName: 'Item B', warehouseId: 2, warehouseName: 'Branch Depot', quantity: 5, unitPrice: 2000, totalPrice: 10000 },
      ],
      warehouseSections: [
        { warehouseId: 1, warehouseCode: 'WH-01', warehouseName: 'Main Depot', billId: 1, billNumber: 'HLD-1', items: [{ id: 1, productSku: 'P-1', productName: 'Item A', quantity: 2, unitPrice: 2500, totalPrice: 5000 }], packing: { boxes: 2, bags: 1, pBags: 0, others: 0 } },
        { warehouseId: 2, warehouseCode: 'WH-02', warehouseName: 'Branch Depot', billId: 2, billNumber: 'HLD-2', items: [{ id: 2, productSku: 'P-2', productName: 'Item B', quantity: 5, unitPrice: 2000, totalPrice: 10000 }], packing: { boxes: 3, bags: 2, pBags: 1, others: 0 } },
      ],
    };
    const branchOnlyInvoice = {
      id: 702,
      publicId: 'inv-702',
      invoiceNumber: 'INV-2026-0702',
      customerId: 2,
      customerCode: 'C-02',
      customerName: 'South Buyer',
      customerAddress: '20 South Ave',
      customerDeliveryRouteId: 20,
      warehouseId: 2,
      warehouseCode: 'WH-02',
      warehouseName: 'Branch Depot',
      netTotal: 8000,
      subtotal: 8000,
      invoiceDate: '2026-11-28',
      deliveryStatus: 'PENDING',
      packing: { boxes: 4, bags: 5, pBags: 2, others: 1, othersText: '1 drum' },
      items: [
        { id: 3, productSku: 'P-3', productName: 'Item C', warehouseId: 2, warehouseName: 'Branch Depot', quantity: 4, unitPrice: 2000, totalPrice: 8000 },
      ],
    };
    const northInvoice = {
      id: 700,
      publicId: 'inv-700',
      invoiceNumber: 'INV-2026-0700',
      customerId: 1,
      customerCode: 'C-01',
      customerName: 'North Buyer',
      customerAddress: '10 North St',
      customerDeliveryRouteId: 10,
      warehouseId: 1,
      warehouseName: 'Main Depot',
      netTotal: 3000,
      deliveryStatus: 'PENDING',
      packing: { boxes: 1, bags: 0, pBags: 0, others: 0 },
      items: [],
    };

    const pendingInvoices = [northInvoice, multiWhInvoice, branchOnlyInvoice];
    let trips = [];
    let createdPayload = null;
    let updatedCalls = [];
    let cancelledCalls = [];
    const printedDocs = [];

    window.open = (_url, _target) => ({
      closed: false,
      focus() {},
      print() {},
      document: {
        readyState: 'complete',
        querySelectorAll() { return []; },
        open() {},
        write(html) { printedDocs.push(html); },
        close() {},
      },
    });

    apis.default.get = async url => ({
      data: url === '/users/lookup' ? employees
        : url === '/warehouses' ? warehouses
        : url === '/customers' ? customers
        : [],
    });
    apis.customerApi.getAll = async () => ({ data: customers });
    apis.deliveryRouteApi.getAll = async () => ({ data: routes });
    apis.vehicleApi.getAll = async () => ({ data: vehicles });
    apis.deliveryApi.getPendingInvoices = async () => ({ data: pendingInvoices });
    apis.deliveryApi.getPendingRejectedReturns = async ids => ({
      data: ids.includes(701)
        ? [{
            id: 901,
            returnNumber: 'SR-901',
            customerName: 'South Buyer',
            customerCode: 'C-02',
            invoiceNumber: 'INV-2026-0701',
            invoiceDate: '2026-11-28',
            invoiceCreatedAt: '2026-11-28T09:15:00',
            returnDate: '2026-11-28',
            totalAmount: 2500,
            items: [{ id: 1, productName: 'Item A', productSku: 'P-1', quantity: 1, totalAmount: 2500, reason: 'Damaged seal' }],
          }]
        : [],
    });
    apis.deliveryApi.search = async () => ({ data: trips });
    apis.deliveryApi.getById = async id => ({ data: trips.find(t => t.id === id) });
    apis.deliveryApi.cancel = async (id, payload) => {
      cancelledCalls.push({ id, payload });
      trips = trips.map(t => (t.id === id ? { ...t, status: 'CANCELLED', cancellationReason: payload.cancellationReason } : t));
      return { data: trips.find(t => t.id === id) };
    };
    apis.salesApi.getById = async id => {
      const inv = pendingInvoices.find(i => String(i.id) === String(id) || i.publicId === id);
      return { data: inv };
    };
    apis.deliveryApi.create = async payload => {
      createdPayload = payload;
      const picked = pendingInvoices.filter(i => payload.invoiceIds.includes(i.id));
      const record = {
        ...payload,
        id: 99,
        deliveryNumber: 'DEL-MULTI-01',
        routeName: routes.find(r => r.id === payload.routeId)?.routeName,
        vehicleNumber: vehicles[0].vehicleNumber,
        driverName: 'Kasun Driver',
        assistantStaffName: 'Nimal Helper',
        status: 'SCHEDULED',
        totalAmount: picked.reduce((s, i) => s + i.netTotal, 0),
        totalInvoicesCount: picked.length,
        invoices: picked,
      };
      trips = [record];
      return { data: record };
    };
    apis.deliveryApi.update = async (id, payload) => {
      updatedCalls.push({ id, payload });
      const existing = trips.find(t => t.id === id) || {};
      const picked = pendingInvoices.filter(i => payload.invoiceIds.includes(i.id));
      const updated = {
        ...existing,
        ...payload,
        id,
        routeName: routes.find(r => r.id === payload.routeId)?.routeName || existing.routeName,
        vehicleNumber: vehicles.find(v => v.id === payload.vehicleId)?.vehicleNumber || existing.vehicleNumber,
        driverName: payload.driverId ? 'Kasun Driver' : null,
        assistantStaffName: payload.assistantStaffId ? 'Nimal Helper' : null,
        status: payload.isDraft ? 'DRAFT' : existing.status === 'DRAFT' ? 'SCHEDULED' : existing.status,
        totalAmount: picked.reduce((s, i) => s + i.netTotal, 0),
        totalInvoicesCount: picked.length,
        invoices: picked,
      };
      trips = trips.map(t => (t.id === id ? updated : t));
      return { data: updated };
    };

    const { default: DeliveryHub } = await server.ssrLoadModule('/src/views/DeliveryHub.jsx');
    const { AuthProvider } = await server.ssrLoadModule('/src/context/AuthContext.jsx');
    const { ToastProvider } = await server.ssrLoadModule('/src/context/ToastContext.jsx');

    await act(async () => {
      root.render(
        React.createElement(AuthProvider, null,
          React.createElement(ToastProvider, null, React.createElement(DeliveryHub)))
      );
    });

    const button = text => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text);
    await act(async () => button('New Delivery').click());

    const field = label => host.querySelector(`input[aria-label="${label}"]`);
    const routeField = () => field('Delivery route');
    const typeAndPick = async (label, queryText, optionText, optionListAria) => {
      const input = field(label);
      await act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, queryText);
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
      const selector = optionListAria ? `[aria-label="${optionListAria}"] [role="option"]` : '.delivery-combobox-portal [role="option"], .staff-search-portal [role="option"]';
      const opt = [...document.querySelectorAll(selector)].find(el => el.textContent.includes(optionText));
      assert.ok(opt, `Expected option "${optionText}" for ${label}`);
      if (optionListAria === 'Delivery route options') {
        assert.match(opt.textContent, /North Route.*North Zone|South Route.*South Zone/);
        assert.doesNotMatch(opt.textContent, /R-10|R-20|customers/);
        assert.ok(Math.abs(parseFloat(window.getComputedStyle(opt).height) - (96 / 2.54)) < 0.5, 'Route dropdown option is 1cm tall');
      } else if (optionListAria === 'Vehicle options') {
        assert.match(opt.textContent, /WP-TRK-005.*Lorry/);
        assert.doesNotMatch(opt.textContent, /TRUCK|AVAILABLE|Kasun Driver/);
        assert.ok(Math.abs(parseFloat(window.getComputedStyle(opt).minHeight) - (96 / 2.54)) < 0.5, 'Vehicle dropdown option is at least 1cm tall');
      }
      await act(async () => opt.click());
    };

    const expectedPlaceholders = {
      'Delivery route': 'Search route',
      Vehicle: 'Search vehicle',
      Driver: 'Search driver',
      'Delivery assistant': 'Search delivery assistant',
    };
    for (const label of ['Delivery route', 'Vehicle', 'Driver', 'Delivery assistant']) {
      const el = field(label);
      assert.ok(el, `${label} search bar input must exist`);
      assert.equal(el.getAttribute('role'), 'combobox', `${label} exposes combobox role`);
      assert.equal(el.value, '', `${label} starts empty instead of pre-selected`);
      assert.equal(el.getAttribute('placeholder'), expectedPlaceholders[label], `${label} shows concise placeholder`);
      assert.ok(host.querySelector(`button[aria-label="Toggle ${label} dropdown"]`), `${label} has dropdown toggle button`);
    }
    assert.equal(host.querySelector('input[aria-label="Search delivery invoices"]')?.getAttribute('placeholder'), 'Search invoice');

    assert.equal(routeField().disabled, false, 'Route starts unlocked before any invoice is added');
    assert.equal(host.querySelector('input[aria-label="Filter added delivery invoices"]'), null, 'Filter search bar is removed from New Delivery page');
    assert.doesNotMatch(host.textContent, /Invoices to load|Loaded Value:/, 'Invoices to load and Loaded Value header bar are removed from New Delivery page');
    assert.ok(host.querySelector('.delivery-group-table table.erp-table.sales-table-is-empty .sales-table-empty'), 'Empty delivery invoice table uses shared SalesTableEmptyState matching Customer and Employee tables');
    const addedInvoicesTable = host.querySelector('.delivery-group-table table');
    assert.equal(window.getComputedStyle(addedInvoicesTable).minWidth, '600px', 'Add invoice table uses GRN 600px minWidth');
    assert.deepEqual([...addedInvoicesTable.querySelectorAll('thead th')].map(th => th.textContent.trim()), ['Invoice Number', 'Customer / Address', 'Date', 'Net Total (LKR)', 'Actions']);
    assert.ok(addedInvoicesTable.querySelector('thead th:nth-child(4)').classList.contains('grn-number'), 'Net Total header uses GRN numeric right-alignment');
    assert.ok(addedInvoicesTable.querySelector('thead th:nth-child(5)').classList.contains('erp-table-actions'), 'Actions header aligns right like GRN');
    assert.match(window.getComputedStyle(host.querySelector('textarea[aria-label="Delivery notes"]')).height, /^(1\.8cm|68\.\d*px)$/, 'Delivery remarks textarea height is 1.8cm');
    assert.equal(host.querySelector('.rejected-return-picker'), null, 'Bottom rejected goods section is removed from New Delivery page');
    const urgentToolbarBtn = host.querySelector('.delivery-group-picker-controls button[aria-label="Urgent Invoices"]');
    const rejectedToolbarBtn = host.querySelector('.delivery-group-picker-controls button[aria-label="Rejected Sales Return"]');
    assert.ok(rejectedToolbarBtn, 'Rejected Sales Return button sits next to Add and Urgent Invoices');
    assert.equal(urgentToolbarBtn.textContent.trim(), 'Urgent Invoices', 'Urgent Invoices button shows no count');
    assert.equal(rejectedToolbarBtn.textContent.trim(), 'Rejected Sales Return', 'Rejected Sales Return button shows no count');
    assert.equal(urgentToolbarBtn.querySelector('svg'), null, 'Urgent Invoices button icon is removed');
    assert.equal(rejectedToolbarBtn.querySelector('svg'), null, 'Rejected Sales Return button icon is removed');
    assert.equal(host.querySelector('button[aria-label="Add to table"]')?.textContent.trim(), 'Add', 'Add to table button displays compact Add text');
    const addInvoiceSearchIcon = host.querySelector('.delivery-group-picker-controls .delivery-search-anchor > .erp-search-group > svg');
    assert.equal(addInvoiceSearchIcon?.style.top, 'calc(50% - 8px)', 'Invoice search icon centers without transform override');
    assert.equal(addInvoiceSearchIcon?.style.transform || '', '', 'Invoice search icon does not depend on CSS transform');

    // Trigger validation and verify Required appears inline beside each field label
    await act(async () => button('Create Delivery').click());
    const requiredAlerts = [...host.querySelectorAll('.delivery-field-label-row .delivery-field-inline-error[role="alert"]')];
    assert.equal(requiredAlerts.length, 5, 'Delivery route, Vehicle, Planned departure, Driver, and Assistant show inline Required error beside label');
    assert.ok(requiredAlerts.every(el => el.textContent === 'Required' && el.closest('.delivery-field-label-row').querySelector('span')?.textContent.includes('*')));

    // Step 1: Search & select route (North Route)
    await typeAndPick('Delivery route', 'North', 'North Route', 'Delivery route options');

    const setSearch = async value => {
      const input = host.querySelector('input[aria-label="Search delivery invoices"]');
      await act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
        input.dispatchEvent(new window.Event('input', { bubbles: true }));
      });
    };

    // Add INV-2026-0700 (North Route): verify dropdown select shows in search bar and Add to Table commits it
    const addToTableBtn = host.querySelector('button[aria-label="Add to table"]');
    assert.equal(addToTableBtn.disabled, true, 'Add to Table stays disabled until a dropdown invoice row is selected');
    await act(async () => host.querySelector('input[aria-label="Search delivery invoices"]').click());
    await setSearch('INV-2026-0700');
    const firstInvoiceOption = [...document.querySelectorAll('[aria-label="Invoice search results"] [role="option"]')].find(el => el.textContent.includes('INV-2026-0700'));
    assert.ok(firstInvoiceOption, 'Expected invoice search dropdown option');
    const [leftCol, rightCol] = firstInvoiceOption.querySelectorAll(':scope > span');
    assert.match(leftCol.textContent, /INV-2026-0700/);
    assert.doesNotMatch(leftCol.textContent, /C-01|LKR/);
    assert.match(rightCol.textContent, /North Buyer.*10 North St/s);
    assert.doesNotMatch(rightCol.textContent, /C-01|LKR/, 'Invoice search dropdown omits customer code and invoice value');
    assert.equal(window.getComputedStyle(rightCol).textAlign, 'right', 'Customer name and address align right');
    const optionHeightPx = parseFloat(window.getComputedStyle(firstInvoiceOption).height);
    assert.ok(Math.abs(optionHeightPx - (96 / 2.54)) < 0.5, `Invoice search dropdown option height should be 1cm (~37.8px), got ${optionHeightPx}px`);
    await act(async () => firstInvoiceOption.click());
    assert.match(host.querySelector('input[aria-label="Search delivery invoices"]').value, /INV-2026-0700/, 'Selected invoice renders inside the search bar before adding');
    assert.equal(document.querySelector('[aria-label="Invoice search results"]'), null, 'Dropdown closes after picking row into search bar');
    assert.equal(routeField().disabled, false, 'Clicking dropdown row does not auto-add to table yet');
    assert.equal(addToTableBtn.disabled, false, 'Add to Table enables after choosing an invoice row');
    await act(async () => addToTableBtn.click());
    assert.equal(host.querySelector('input[aria-label="Search delivery invoices"]').value, '', 'Search bar clears after Add to Table');

    // Once an invoice is added, route cannot be changed
    assert.equal(routeField().disabled, true, 'Route locks once an invoice is added');
    const routeLockedNote = host.querySelector('.delivery-route-locked-note');
    assert.ok(routeLockedNote && /Remove added invoices to change route/.test(routeLockedNote.textContent));
    assert.equal(routeLockedNote.style.fontSize, '10px', 'Route lock helper renders as a compact small label');

    // Remove INV-2026-0700 -> route unlocks
    await act(async () => host.querySelector('[aria-label="Remove invoice INV-2026-0700 from delivery"]').click());
    await act(async () => document.querySelector('.purchase-remove-confirm').click());
    assert.equal(routeField().disabled, false, 'Deleting added invoice unlocks route selection');

    // Switch to South Route via dropdown toggle, then search/select Vehicle, Driver, Assistant
    await act(async () => host.querySelector('button[aria-label="Toggle Delivery route dropdown"]').click());
    await act(async () => [...document.querySelectorAll('[aria-label="Delivery route options"] [role="option"]')].find(el => el.textContent.includes('South Route')).click());
    // Verify Driver and Assistant dropdown options stack the code below the name
    const driverInput = host.querySelector('input[aria-label="Driver"]');
    await act(async () => driverInput.click());
    const driverTitle = document.querySelector('[aria-label="Staff search results"] [role="option"] .purchase-result-title');
    assert.ok(driverTitle?.classList.contains('staff-result-code-below'));
    assert.equal(driverTitle.children[0]?.className, 'purchase-result-name');
    assert.equal(driverTitle.children[1]?.className, 'purchase-result-code');
    assert.equal(window.getComputedStyle(driverTitle).flexDirection, 'column');

    await act(async () => [...document.querySelectorAll('[aria-label="Staff search results"] [role="option"]')].find(o => o.textContent.includes('Kasun Driver')).click());
    const assistantInput = host.querySelector('input[aria-label="Delivery assistant"]');
    await act(async () => assistantInput.click());
    const assistantTitle = document.querySelector('[aria-label="Staff search results"] [role="option"] .purchase-result-title');
    assert.ok(assistantTitle?.classList.contains('staff-result-code-below'));
    assert.equal(assistantTitle.children[0]?.className, 'purchase-result-name');
    assert.equal(assistantTitle.children[1]?.className, 'purchase-result-code');
    assert.equal(window.getComputedStyle(assistantTitle).flexDirection, 'column');
    await act(async () => [...document.querySelectorAll('[aria-label="Staff search results"] [role="option"]')].find(o => o.textContent.includes('Nimal Helper')).click());

    await typeAndPick('Vehicle', 'WP-TRK', 'WP-TRK-005', 'Vehicle options');

    // Fill Planned departure and Planned arrival (next month to remain valid at any hour)
    await act(async () => host.querySelector('[aria-label="Planned departure"]').click());
    await act(async () => document.querySelector('.date-range-popover [aria-label="Next month"]').click());
    await act(async () => document.querySelector('.date-range-popover .date-range-day:not(:disabled):not(.outside-month)').click());
    await act(async () => {
      const time = document.querySelector('[aria-label="Planned departure time"]');
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(time, '08:30');
      time.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => [...document.querySelectorAll('.date-range-popover button')].find(b => b.textContent === 'Done').click());

    await act(async () => host.querySelector('[aria-label="Planned arrival"]').click());
    await act(async () => document.querySelector('.date-range-popover .date-range-day:not(:disabled):not(.outside-month)').click());
    await act(async () => {
      const time = document.querySelector('[aria-label="Planned arrival time"]');
      Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(time, '14:30');
      time.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => [...document.querySelectorAll('.date-range-popover button')].find(b => b.textContent === 'Done').click());

    for (const invNo of ['INV-2026-0701', 'INV-2026-0702']) {
      await setSearch(invNo);
      await act(async () => [...document.querySelectorAll('[aria-label="Invoice search results"] [role="option"]')].find(el => el.textContent.includes(invNo)).click());
      await act(async () => host.querySelector('button[aria-label="Add to table"]').click());
    }
    assert.equal(routeField().disabled, true, 'Route stays locked after adding South Route invoices');
    assert.equal(host.querySelector('[aria-label="Urgent Invoices added label"]'), null, 'Zero urgent label is hidden before adding urgent invoices');
    assert.equal(host.querySelector('[aria-label="Rejected Sales Return added label"]'), null, 'Zero rejected return label is hidden before adding returns');

    // Verify Rejected Sales Return popup matches Urgent Invoices popup: half-width search, 240px dropdown, GRN table, no extra labels, Total beside Done
    await act(async () => host.querySelector('button[aria-label="Rejected Sales Return"]').click());
    const rejectedModal = host.querySelector('[role="dialog"][aria-label="Rejected Sales Returns Modal"]');
    assert.ok(rejectedModal, 'Rejected Sales Returns Modal opens from toolbar button');
    assert.equal(window.getComputedStyle(rejectedModal).height, '620px', 'Modal maintains fixed height across empty/filled states');
    assert.equal(window.getComputedStyle(rejectedModal).maxHeight, 'min(620px, calc(100dvh - 32px))');
    assert.equal(window.getComputedStyle(rejectedModal.querySelector('.delivery-group-picker')).width, '50%', 'Rejected Sales Return modal search bar stays half width like Urgent modal');
    const rejAddBtn = rejectedModal.querySelector('button[aria-label="Add rejected return to table"]');
    const rejSearch = rejectedModal.querySelector('input[aria-label="Search rejected returns"]');
    assert.equal(rejAddBtn.disabled, true, 'Rejected modal Add is disabled before dropdown selection');
    await act(async () => rejSearch.click());
    const rejDropdown = rejectedModal.querySelector('[aria-label="Rejected return search results"]');
    assert.equal(window.getComputedStyle(rejDropdown).maxHeight, '240px', 'Rejected popup dropdown matches Urgent 240px maxHeight');
    const srOpt = [...rejDropdown.querySelectorAll('[role="option"]')].find(el => el.textContent.includes('SR-901'));
    assert.ok(srOpt && /SR-901.*South Buyer.*Item A × 1/s.test(srOpt.textContent));
    await act(async () => srOpt.click());
    assert.match(rejSearch.value, /SR-901/, 'Selected rejected return shows in modal search bar');
    assert.equal(rejAddBtn.disabled, false);
    await act(async () => rejAddBtn.click());
    assert.equal(window.getComputedStyle(rejectedModal).height, '620px', 'Modal height stays fixed after adding item');
    assert.deepEqual([...rejectedModal.querySelectorAll('table thead th')].map(th => th.textContent.trim()), ['Return #', 'Customer / Invoice', 'Rejected Goods', 'Date', 'Value (LKR)', 'Actions']);
    assert.ok(rejectedModal.querySelector('table thead th:nth-child(5)').classList.contains('grn-number'), 'Rejected modal Value header uses GRN numeric right-alignment');
    assert.ok(rejectedModal.querySelector('table thead th:nth-child(6)').classList.contains('erp-table-actions'), 'Rejected modal Actions header aligns right like GRN');
    assert.match(rejectedModal.querySelector('table').textContent, /SR-901.*South Buyer.*Damaged seal.*2,500\.00/s);
    assert.doesNotMatch(rejectedModal.textContent, /rejected returns? added|Waiting for customer invoices|in table ·|Clear All/i, 'Extra strip and meta labels removed from Rejected Sales Return popup');
    assert.match(rejectedModal.querySelector('.delivery-picker-modal-footer').textContent, /Total:\s*LKR\s*2,500\.00.*Done/s, 'Only Total stays on the same line as Done button');
    await act(async () => [...rejectedModal.querySelectorAll('button')].find(b => b.textContent.trim() === 'Done').click());
    assert.equal(host.querySelector('[role="dialog"][aria-label="Rejected Sales Returns Modal"]'), null);
    const rejectedAddedLabel = host.querySelector('[aria-label="Rejected Sales Return added label"]');
    assert.ok(rejectedAddedLabel && rejectedAddedLabel.tagName === 'SPAN', 'Added rejected return indicator renders as an inline label');
    assert.match(rejectedAddedLabel.textContent, /1\s+return.*2,500\.00/);
    assert.equal(host.querySelector('button[aria-label="Rejected Sales Return"]').textContent.trim(), 'Rejected Sales Return', 'Rejected Sales Return button stays without count after adding');

    // Verify Urgent Invoices modal maintains fixed height, compact dropdown, excludes South Route (0701, 0702), and does NOT add INV-2026-0700 or SR-901 into the main New Delivery table
    await act(async () => host.querySelector('button[aria-label="Urgent Invoices"]').click());
    const urgentModal = host.querySelector('[role="dialog"][aria-label="Add Urgent Invoices Modal"]');
    assert.ok(urgentModal && urgentModal.querySelector('table') && urgentModal.querySelector('input[aria-label="Search urgent invoices"]'));
    assert.equal(window.getComputedStyle(urgentModal).height, '620px', 'Urgent modal keeps constant height');
    assert.equal(window.getComputedStyle(urgentModal.querySelector('.delivery-group-picker')).width, '50%', 'Urgent modal search bar container stays half width');
    await act(async () => urgentModal.querySelector('input[aria-label="Search urgent invoices"]').click());
    const urgentDropdown = urgentModal.querySelector('[aria-label="Urgent invoice search results"]');
    assert.equal(window.getComputedStyle(urgentDropdown).maxHeight, '240px', 'Urgent modal dropdown height is comfortably increased');
    const urgentOpts = [...urgentDropdown.querySelectorAll('[role="option"]')];
    const urgentDropText = urgentOpts.map(o => o.textContent).join(' ');
    assert.ok(urgentDropText.includes('INV-2026-0700'), 'Other-route invoice appears in Urgent dropdown');
    assert.doesNotMatch(urgentDropText, /INV-2026-0701|INV-2026-0702/, 'Same-route invoices do not show in Urgent Invoices popup');
    await act(async () => urgentOpts.find(o => o.textContent.includes('INV-2026-0700')).click());
    await act(async () => urgentModal.querySelector('button[aria-label="Add urgent invoice to table"]').click());
    assert.match(urgentModal.querySelector('table').textContent, /INV-2026-0700/);
    assert.deepEqual([...urgentModal.querySelectorAll('table thead th')].map(th => th.textContent.trim()), ['Invoice Number', 'Customer / Address', 'Date', 'Net Total (LKR)', 'Actions']);
    assert.ok(urgentModal.querySelector('table thead th:nth-child(4)').classList.contains('grn-number'), 'Urgent modal Net Total header uses GRN numeric right-alignment');
    assert.ok(urgentModal.querySelector('table thead th:nth-child(5)').classList.contains('erp-table-actions'), 'Urgent modal Actions header aligns right like GRN');
    assert.doesNotMatch(urgentModal.textContent, /urgent invoices? added to this delivery|other-route available/i, 'Extra bottom labels removed from Urgent Invoices popup');
    assert.match(urgentModal.querySelector('.delivery-picker-modal-footer').textContent, /Total:\s*LKR\s*3,000\.00.*Done/s, 'Only Total stays on the same line as Done button');
    assert.doesNotMatch(host.querySelector('.delivery-items table').textContent, /INV-2026-0700|SR-901/, 'Urgent invoices and rejected sales returns must never appear in the New Delivery route table');
    assert.match(host.querySelector('[aria-label="Urgent Invoices added label"]').textContent, /1\s+invoice.*3,000\.00/);
    assert.equal(host.querySelector('button[aria-label="Urgent Invoices"]').textContent.trim(), 'Urgent Invoices', 'Urgent Invoices button stays without count after adding');
    await act(async () => urgentModal.querySelector('button[aria-label="Remove urgent invoice INV-2026-0700"]').click());
    assert.equal(host.querySelector('[aria-label="Urgent Invoices added label"]'), null);
    await act(async () => [...urgentModal.querySelectorAll('button')].find(b => b.textContent.trim() === 'Done').click());

    // Submit delivery creation
    await act(async () => button('Create Delivery').click());
    assert.ok(createdPayload, 'Create delivery submits payload');
    assert.equal(createdPayload.routeId, 20);
    assert.equal(createdPayload.vehicleId, 5);
    assert.equal(createdPayload.driverId, 11);
    assert.equal(createdPayload.assistantStaffId, 12);
    assert.equal(createdPayload.warehouseId, null, 'Delivery does not hardcode warehouses[0]');
    assert.deepEqual(createdPayload.invoiceIds, [701, 702]);
    assert.deepEqual(createdPayload.rejectedReturnIds, [901]);
    assert.equal(host.querySelector('.delivery-workspace'), null, 'Returns to directory after creation');

    // Open created delivery popup
    await act(async () => host.querySelector('tbody tr').click());
    const dialog = host.querySelector('[role="dialog"]');
    assert.ok(dialog, 'Delivery popup opens');
    const detailsCard = dialog.querySelector('.purchase-inspection-details-card');
    assert.ok(detailsCard, 'Delivery details uses GRN details card');
    assert.equal(detailsCard.querySelector('[aria-label="Print Delivery Loading Sheet"]'), null, 'Print Loading Sheet removed from details card');
    assert.equal(detailsCard.querySelector('[aria-label="Print Delivery Invoices"]'), null, 'Print Invoices removed from details card');
    const detailsListEl = detailsCard.querySelector('dl[aria-label="Delivery details"]');
    const detailsText = detailsListEl.textContent;
    const detailLabels = [...detailsListEl.querySelectorAll('dt')].map(dt => dt.textContent.trim());
    assert.deepEqual(detailLabels, ['Route', 'Vehicle', 'Driver', 'Assistant', 'Planned departure', 'Planned arrival', 'Rescheduled reason', 'Remarks'], 'Details card shows Planned departure and Planned arrival before dispatch');
    assert.ok(detailsText.includes('Kasun Driver') && detailsText.includes('Nimal Helper'));
    assert.equal(detailsListEl.lastElementChild?.classList.contains('purchase-inspection-detail-wide'), false, 'Remarks shares the Rescheduled reason row instead of spanning a separate wide row');
    assert.doesNotMatch(detailsText, /📞/, 'Driver and assistant phone numbers are omitted from details card');
    const printInvoicesBtn = dialog.querySelector('.purchase-inspection-table-toolbar [aria-label="Print Delivery Invoices"]');
    const printSummaryBtn = dialog.querySelector('.purchase-inspection-table-toolbar [aria-label="Print Delivery"]');
    assert.ok(printInvoicesBtn, 'Print Invoices sits beside the Invoices search bar');
    assert.ok(printSummaryBtn, 'Print Delivery button sits in the Invoices toolbar');
    assert.equal(window.getComputedStyle(printInvoicesBtn).backgroundColor, window.getComputedStyle(printSummaryBtn).backgroundColor, 'Print Invoices matches Print button background color');
    assert.equal(window.getComputedStyle(printInvoicesBtn).color, window.getComputedStyle(printSummaryBtn).color, 'Print Invoices matches Print button text color');
    assert.deepEqual(
      [...dialog.querySelectorAll('.purchase-inspection-table thead th')].map(th => th.textContent.trim()),
      ['Invoice number', 'Customer', 'Address', 'Amount (LKR)', 'Paid amount (LKR)', 'Status'],
      'Popup table includes Paid amount (LKR) column for each invoice'
    );
    assert.ok(dialog.querySelector('.purchase-inspection-table thead th:nth-child(4)')?.classList.contains('purchase-inspection-number'), 'Amount column right-aligns like GRN');
    assert.ok(dialog.querySelector('.purchase-inspection-table thead th:nth-child(5)')?.classList.contains('purchase-inspection-number'), 'Paid amount column right-aligns like GRN');
    assert.equal(window.getComputedStyle(dialog.querySelector('.purchase-inspection-table table')).tableLayout, 'fixed', 'Popup invoices table uses fixed aligned column layout');
    assert.equal(window.getComputedStyle(dialog.querySelector('.purchase-inspection-table thead th:nth-child(5)')).paddingRight, '24px', 'Paid amount column leaves spacing before Status column');
    assert.equal(window.getComputedStyle(dialog.querySelector('.purchase-inspection-table thead th:nth-child(6)')).textAlign, 'center', 'Status column header and badges align centered');
    const popupStatusBadges = [...dialog.querySelectorAll('.purchase-inspection-table tbody td:nth-child(6) .erp-status-badge')].map(el => el.textContent.trim().toUpperCase());
    assert.ok(popupStatusBadges.length > 0 && popupStatusBadges.every(txt => txt === 'SCHEDULED'), 'Invoices on a SCHEDULED delivery display SCHEDULED status instead of OUT FOR DELIVERY');

    // Verify Invoices & Loading Sheet nav tabs are removed, and Loading Sheet button beside search bar opens print-style Loading Sheet popup
    assert.equal(dialog.querySelectorAll('[role="tab"]').length, 0, 'Invoices and Loading Sheet nav tabs are removed so table gets full popup height');
    const loadingSheetBtn = dialog.querySelector('.purchase-inspection-table-toolbar [aria-label="Open Loading Sheet"]');
    assert.ok(loadingSheetBtn && loadingSheetBtn.textContent.includes('Loading Sheet'), 'Loading Sheet button sits beside the Invoices search bar');
    await act(async () => loadingSheetBtn.click());

    const loadingModal = host.querySelector('[role="dialog"][aria-label="Loading Sheet Popup"]');
    assert.ok(loadingModal, 'Clicking Loading Sheet opens print-style Loading Sheet popup');
    assert.match(loadingModal.textContent, /NBH ENTERPRISE.*Loading Sheet.*DEL-MULTI-01/s);
    const sheet = loadingModal.querySelector('[aria-label="Delivery loading sheet"]');
    assert.ok(sheet, 'Loading sheet view renders inside modal');
    assert.match(loadingModal.textContent, /Main Depot.*Branch Depot|Branch Depot.*Main Depot/);

    const branchSection = sheet.querySelector('[aria-label="Loading sheet for Branch Depot"]');
    const mainSection = sheet.querySelector('[aria-label="Loading sheet for Main Depot"]');
    assert.ok(branchSection && mainSection, 'Loading sheet shows separate warehouse groups on one sheet');

    // Main Depot: INV-2026-0701 (Box 2, Bag 1, P. Bag 0)
    assert.match(mainSection.textContent, /INV-2026-0701/);
    const mainFooter = [...mainSection.querySelectorAll('tfoot td')].map(td => td.textContent.trim());
    assert.deepEqual(mainFooter, ['Total', '2', '1', '0', '0']);

    // Branch Depot: INV-2026-0701 (Box 3, Bag 2, P. Bag 1) + INV-2026-0702 (Box 4, Bag 5, P. Bag 2, 1 drum) -> Box 7, Bag 7, P. Bag 3
    assert.match(branchSection.textContent, /INV-2026-0701/);
    assert.match(branchSection.textContent, /INV-2026-0702/);
    const branchFooter = [...branchSection.querySelectorAll('tfoot td')].map(td => td.textContent.trim());
    assert.deepEqual(branchFooter, ['Total', '7', '7', '3', '1 (1 drum)']);
    assert.match(window.getComputedStyle(branchSection.querySelector('tfoot td')).backgroundColor, /#f0f9ff|rgb\(240,\s*249,\s*255\)/i);

    // Print Loading Sheet from print-style Loading Sheet popup, then close back to Invoices popup
    await act(async () => loadingModal.querySelector('[aria-label="Print Loading Sheet"]').click());
    const loadingSheetHtml = printedDocs.at(-1);
    assert.match(loadingSheetHtml, /LOADING SHEET/);
    assert.match(loadingSheetHtml, /Branch Depot/);
    assert.match(loadingSheetHtml, /Main Depot/);
    assert.match(loadingSheetHtml, /INV-2026-0701/);
    assert.match(loadingSheetHtml, /INV-2026-0702/);
    assert.match(loadingSheetHtml, /Box: <b>9<\/b>/);
    assert.match(loadingSheetHtml, /Bag: <b>8<\/b>/);
    assert.match(loadingSheetHtml, /P\. Bag: <b>3<\/b>/);

    await act(async () => loadingModal.querySelector('button[aria-label="Close loading sheet"]').click());
    assert.equal(host.querySelector('[role="dialog"][aria-label="Loading Sheet Popup"]'), null, 'Loading Sheet popup closes cleanly');
    await act(async () => dialog.querySelector('.purchase-inspection-table-toolbar [aria-label="Print Delivery Invoices"]').click());
    const invoicesHtml = printedDocs.at(-1);
    assert.match(invoicesHtml, /INV-2026-0701/);
    assert.match(invoicesHtml, /INV-2026-0702/);
    assert.match(invoicesHtml, /Print Invoices/);

    // Verify Reschedule Delivery popup renders New planned departure and New planned arrival date/time pickers with elevated popovers above modal
    await act(async () => dialog.querySelector('[role="dialog"] button[aria-label="Edit Delivery"]')?.parentElement?.querySelectorAll('button') && [...dialog.querySelectorAll('button')].find(b => b.textContent.includes('Reschedule Delivery')).click());
    const rescheduleDialog = host.querySelector('[role="dialog"][aria-label="Reschedule delivery"]');
    assert.ok(rescheduleDialog, 'Reschedule delivery dialog opens from popup card action');
    assert.equal(rescheduleDialog.querySelector('textarea[aria-label="Reschedule remarks"]'), null, 'Reschedule popup removes remarks textarea');
    assert.doesNotMatch(rescheduleDialog.textContent, /Remarks \/ notes/i, 'Reschedule popup removes remarks label');
    const reschedDepBtn = rescheduleDialog.querySelector('button.date-picker-trigger[aria-label="New planned departure"]');
    const reschedArrBtn = rescheduleDialog.querySelector('button.date-picker-trigger[aria-label="New planned arrival"]');
    assert.ok(reschedDepBtn && reschedArrBtn, 'Reschedule popup includes New planned departure and New planned arrival DatePickers');
    await act(async () => reschedDepBtn.click());
    const reschedDatePopover = document.querySelector('.date-range-popover[aria-label="New planned departure"]');
    assert.ok(reschedDatePopover, 'DatePicker calendar popup opens from New planned departure box');
    assert.ok(Number(window.getComputedStyle(reschedDatePopover).zIndex) > 2000, 'DatePicker calendar popup stacks cleanly above modal backdrop');
    await act(async () => reschedDatePopover.querySelector('button[aria-label="Close date picker"]').click());
    await act(async () => rescheduleDialog.querySelector('button[aria-label="Close delivery status change"]').click());

    // Verify Edit Delivery button in popup opens pre-populated Edit Delivery workspace
    const popupEditBtn = dialog.querySelector('[aria-label="Edit Delivery"]');
    assert.ok(popupEditBtn, 'Edit Delivery button renders in SCHEDULED popup details');
    await act(async () => popupEditBtn.click());
    const editForm = host.querySelector('form[aria-label="Edit delivery"]');
    assert.ok(editForm, 'Edit Delivery workspace opens from popup Edit Delivery button');
    assert.match(editForm.textContent, /Edit Delivery · DEL-MULTI-01/);
    assert.equal(button('Save as Draft'), undefined, 'Save as Draft is hidden when editing scheduled delivery');
    const saveChangesBtn = button('Save Changes');
    assert.ok(saveChangesBtn, 'Save Changes submit button renders for scheduled edit');

    // Update remarks and save scheduled edit
    const notesInput = editForm.querySelector('textarea[aria-label="Delivery notes"]');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set;
      setter.call(notesInput, 'Updated delivery remarks');
      notesInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => saveChangesBtn.click());
    assert.equal(updatedCalls.length, 1);
    assert.equal(updatedCalls[0].id, 99);
    assert.equal(updatedCalls[0].payload.notes, 'Updated delivery remarks');

    // Seed DRAFT, RESCHEDULED, and IN_TRANSIT rows to check Action edit icon + popup rules
    trips = [
      trips[0],
      {
        id: 100,
        deliveryNumber: 'DEL-DRAFT-02',
        routeId: 20,
        routeName: 'South Route',
        vehicleId: 5,
        vehicleNumber: 'WP-TRK-005',
        driverId: 11,
        driverName: 'Kasun Driver',
        assistantStaffId: 12,
        assistantStaffName: 'Nimal Helper',
        scheduledDate: '2026-11-29',
        status: 'DRAFT',
        notes: 'Draft trip',
        totalAmount: 15000,
        totalInvoicesCount: 1,
        invoices: [multiWhInvoice],
      },
      {
        id: 101,
        deliveryNumber: 'DEL-RESCH-03',
        routeId: 20,
        routeName: 'South Route',
        vehicleId: 5,
        vehicleNumber: 'WP-TRK-005',
        driverId: 11,
        driverName: 'Kasun Driver',
        assistantStaffId: 12,
        assistantStaffName: 'Nimal Helper',
        scheduledDate: '2026-12-05',
        plannedDeparture: '2026-12-05T08:00:00',
        plannedArrival: '2026-12-05T14:00:00',
        status: 'RESCHEDULED',
        rescheduleReason: 'Road closed for maintenance',
        notes: 'Rescheduled trip',
        totalAmount: 11000,
        totalInvoicesCount: 2,
        specialInvoiceIds: [700],
        invoices: [branchOnlyInvoice, northInvoice],
      },
      {
        id: 102,
        deliveryNumber: 'DEL-TRANS-04',
        routeId: 20,
        routeName: 'South Route',
        vehicleNumber: 'WP-TRK-005',
        driverName: 'Kasun Driver',
        assistantStaffName: 'Nimal Helper',
        scheduledDate: '2026-11-28',
        departureTime: '2026-11-28T08:45:00',
        status: 'IN_TRANSIT',
        rescheduleReason: 'Priority highway slot',
        notes: 'Locked trip',
        totalAmount: 3000,
        totalInvoicesCount: 1,
        invoices: [northInvoice],
      },
    ];
    await act(async () => host.querySelector('button[aria-label="Refresh Delivery Trips"]').click());

    const tripsTable = host.querySelector('table[aria-label="Delivery Trips"]');
    const tripsHeaders = [...tripsTable.querySelectorAll('thead th')].map(th => th.textContent.trim());
    assert.deepEqual(tripsHeaders, ['Delivery number', 'Route', 'Vehicle', 'Delivery / pickup contact', 'Departure date', 'Status', 'Actions']);
    const tripsStyle = window.getComputedStyle(tripsTable);
    assert.equal(tripsStyle.minWidth, '840px', 'Delivery Trips table matches GRN 840px minWidth instead of overflowing');
    assert.notEqual(tripsStyle.tableLayout, 'fixed', 'Delivery Trips table uses auto layout like GRN');
    const actionsHeaderStyle = window.getComputedStyle(tripsTable.querySelector('thead th:last-child'));
    assert.equal(actionsHeaderStyle.minWidth, '88px', 'Actions column reserves enough room for Edit and Print icons');

    const tableRows = [...host.querySelectorAll('table[aria-label="Delivery Trips"] tbody tr')];
    assert.ok(!tableRows.some(tr => tr.textContent.includes('Locked trip')), 'Remarks are omitted from Delivery Trips table rows');
    const rowByCode = code => [...host.querySelectorAll('table[aria-label="Delivery Trips"] tbody tr')].find(tr => tr.textContent.includes(code));
    assert.ok(rowByCode('DEL-MULTI-01').querySelector('button[aria-label="Edit Delivery Trips"]'), 'SCHEDULED row has Edit icon');
    assert.ok(rowByCode('DEL-DRAFT-02').querySelector('button[aria-label="Edit Delivery Trips"]'), 'DRAFT row has Edit icon');
    assert.equal(rowByCode('DEL-DRAFT-02').querySelector('[data-status="DRAFT"]')?.textContent.trim(), 'DRAFT', 'Draft badge displays uppercase DRAFT in directory table');
    assert.ok(rowByCode('DEL-RESCH-03').querySelector('button[aria-label="Edit Delivery Trips"]'), 'RESCHEDULED row has Edit icon');
    assert.equal(rowByCode('DEL-TRANS-04').querySelector('button[aria-label="Edit Delivery Trips"]'), null, 'IN_TRANSIT row hides Edit icon');

    // Popup on IN_TRANSIT must switch Planned departure -> Departed date while keeping Planned arrival, show Rescheduled reason, Remarks and hide Edit Delivery button
    await act(async () => rowByCode('DEL-TRANS-04').click());
    const transitDetailsText = host.querySelector('[role="dialog"] dl[aria-label="Delivery details"]').textContent;
    assert.match(transitDetailsText, /Departed date.*2026-11-28/s, 'IN_TRANSIT replaces Planned departure with Departed date');
    assert.match(transitDetailsText, /Planned arrival/s, 'IN_TRANSIT keeps Planned arrival until completed');
    assert.match(transitDetailsText, /Rescheduled reason.*Priority highway slot/s, 'Rescheduled reason renders inside details card');
    assert.match(transitDetailsText, /Remarks.*Locked trip/s, 'Remarks remain visible inside popup view');
    assert.equal(host.querySelector('[role="dialog"] [aria-label="Edit Delivery"]'), null, 'IN_TRANSIT popup hides Edit Delivery button');
    await act(async () => host.querySelector('[role="dialog"] [aria-label="Close Delivery details"]').click());

    // Edit RESCHEDULED row via table Action edit icon: route table keeps INV-2026-0702 only while urgent INV-2026-0700 stays in Urgent label and both save together
    await act(async () => rowByCode('DEL-RESCH-03').querySelector('button[aria-label="Edit Delivery Trips"]').click());
    const reschedEditForm = host.querySelector('form[aria-label="Edit delivery"]');
    assert.ok(reschedEditForm && reschedEditForm.textContent.includes('DEL-RESCH-03'));
    const reschedMainTable = reschedEditForm.querySelector('.delivery-items table').textContent;
    assert.ok(reschedMainTable.includes('INV-2026-0702'), 'Route invoice appears in Edit Delivery table');
    assert.doesNotMatch(reschedMainTable, /INV-2026-0700/, 'Saved urgent invoice does not appear in Edit Delivery route table');
    assert.match(reschedEditForm.querySelector('[aria-label="Urgent Invoices added label"]').textContent, /1\s+invoice.*3,000\.00/);
    await act(async () => button('Save Changes').click());
    assert.equal(updatedCalls.length, 2);
    assert.equal(updatedCalls[1].id, 101);
    assert.deepEqual(updatedCalls[1].payload.invoiceIds, [702, 700]);
    assert.deepEqual(updatedCalls[1].payload.specialInvoiceIds, [700]);

    // Edit DRAFT row via table Action edit icon
    await act(async () => [...host.querySelectorAll('table[aria-label="Delivery Trips"] tbody tr')].find(tr => tr.textContent.includes('DEL-DRAFT-02')).querySelector('button[aria-label="Edit Delivery Trips"]').click());
    const draftEditForm = host.querySelector('form[aria-label="Edit delivery"]');
    assert.ok(draftEditForm && draftEditForm.textContent.includes('DEL-DRAFT-02'));
    assert.ok(button('Save as Draft'), 'DRAFT edit keeps Save as Draft option');
    await act(async () => button('Save as Draft').click());
    assert.equal(updatedCalls.length, 3);
    assert.equal(updatedCalls[2].id, 100);
    assert.equal(updatedCalls[2].payload.isDraft, true);

    // Verify GRN-style grey Reset button on Delivery Trips directory filters (status & search/date)
    assert.equal(host.querySelector('button[aria-label="Reset delivery filters"]'), null, 'Reset button is hidden before changing filters');
    const statusTrigger = host.querySelector('button[aria-label="Delivery status"]');
    await act(async () => statusTrigger.click());
    await act(async () => [...document.querySelectorAll('[aria-label="Delivery status options"] [role="option"]')].find(opt => opt.getAttribute('data-value') === 'DRAFT').click());
    assert.match(statusTrigger.textContent, /Draft/);
    const resetBtn = host.querySelector('button[aria-label="Reset delivery filters"]');
    assert.ok(resetBtn, 'Grey Reset button appears when Delivery status filter changes');
    const resetStyle = window.getComputedStyle(resetBtn);
    assert.match(resetStyle.backgroundColor, /#f1f5f9|rgb\(241,\s*245,\s*249\)/i, 'Reset button uses GRN grey background');
    assert.equal(host.querySelectorAll('table[aria-label="Delivery Trips"] tbody tr').length, 1);
    await act(async () => resetBtn.click());
    assert.match(statusTrigger.textContent, /All Statuses/, 'Reset restores Delivery status filter to All');
    assert.equal(host.querySelectorAll('table[aria-label="Delivery Trips"] tbody tr').length, 4);
    assert.equal(host.querySelector('button[aria-label="Reset delivery filters"]'), null, 'Reset button hides once filters return to default');

    const tripSearch = host.querySelector('input[aria-label="Search Delivery Trips"]');
    assert.ok(tripSearch.closest('.erp-search-group') && tripSearch.classList.contains('erp-search-input'), 'Delivery Trips directory search bar uses GRN-standardized SearchBar');
    assert.equal(tripSearch.type, 'text', 'Uses SearchBar text input without native duplicate search clear button');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(tripSearch, 'DEL-TRANS');
      tripSearch.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    assert.ok(host.querySelector('.delivery-directory-search button[aria-label="Clear search text"]'), 'GRN SearchBar clear button renders when search has text');
    const searchResetBtn = host.querySelector('button[aria-label="Reset delivery filters"]');
    assert.ok(searchResetBtn, 'Reset button also appears on Delivery Trips search change');
    await act(async () => searchResetBtn.click());
    assert.equal(tripSearch.value, '', 'Reset clears Delivery Trips search input');
    assert.equal(host.querySelectorAll('table[aria-label="Delivery Trips"] tbody tr').length, 4);

    // Verify uppercase DRAFT badge in popup view and Cancel Delivery button on DRAFT popup
    await act(async () => rowByCode('DEL-DRAFT-02').click());
    const draftDialog = host.querySelector('[role="dialog"]');
    assert.equal(draftDialog.querySelector('[data-status="DRAFT"]')?.textContent.trim(), 'DRAFT', 'Draft badge displays uppercase DRAFT in popup header');
    const draftPopupActionLabels = [...draftDialog.querySelectorAll('.purchase-inspection-detail-actions button')].map(b => b.textContent.trim());
    assert.deepEqual(draftPopupActionLabels, ['Edit Delivery', 'Cancel Delivery'], 'Draft popup shows Edit and Cancel without status change actions');
    await act(async () => draftDialog.querySelector('.purchase-inspection-detail-actions button:last-child').click());
    const cancelDraftDialog = host.querySelector('[role="dialog"][aria-label="Cancel delivery"]');
    assert.ok(cancelDraftDialog, 'Cancel Delivery opens cancel confirmation for Draft trip');
    const cancelReasonInput = cancelDraftDialog.querySelector('textarea[aria-label="Cancellation reason"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(cancelReasonInput, 'Draft no longer required');
      cancelReasonInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => cancelDraftDialog.querySelector('.supplier-status-confirm').click());
    assert.equal(cancelledCalls.length, 1);
    assert.equal(cancelledCalls[0].id, 100);
    const cancelledDraftDetails = host.querySelector('[role="dialog"] dl[aria-label="Delivery details"]');
    assert.deepEqual(
      [...cancelledDraftDetails.querySelectorAll('dt')].map(dt => dt.textContent.trim()),
      ['Route', 'Vehicle', 'Driver', 'Assistant', 'Planned departure', 'Planned arrival', 'Cancelled reason', 'Remarks'],
      'Cancelled delivery shows its reason in the popup'
    );
    assert.match(cancelledDraftDetails.textContent, /Cancelled reason.*Draft no longer required/s);
    assert.ok(host.querySelectorAll('[role="dialog"] .purchase-inspection-table tbody tr').length > 0, 'Cancelled delivery keeps invoices visible in table');
    await act(async () => host.querySelector('[role="dialog"] [aria-label="Close Delivery details"]').click());

    // Verify DELIVERED delivery trip popup removes Cancel Delivery action button and switches to Departed date & Arrived date
    trips.push({
      id: 103,
      deliveryNumber: 'DEL-DELV-05',
      routeId: 20,
      routeName: 'South Route',
      vehicleNumber: 'WP-TRK-005',
      driverName: 'Kasun Driver',
      assistantStaffName: 'Nimal Helper',
      scheduledDate: '2026-11-27',
      departureTime: '2026-11-27T08:00:00',
      returnTime: '2026-11-27T15:30:00',
      status: 'DELIVERED',
      notes: 'Completed run',
      totalAmount: 3000,
      totalInvoicesCount: 1,
      invoices: [northInvoice],
    });
    await act(async () => host.querySelector('button[aria-label="Refresh Delivery Trips"]').click());
    await act(async () => rowByCode('DEL-DELV-05').click());
    const deliveredDialog = host.querySelector('[role="dialog"]');
    const deliveredDetailsText = deliveredDialog.querySelector('dl[aria-label="Delivery details"]').textContent;
    assert.match(deliveredDetailsText, /Departed date.*2026-11-27/s, 'DELIVERED shows actual Departed date');
    assert.match(deliveredDetailsText, /Arrived date.*2026-11-27/s, 'DELIVERED switches Planned arrival to actual Arrived date');
    const deliveredActionLabels = [...deliveredDialog.querySelectorAll('.purchase-inspection-detail-actions button')].map(b => b.textContent.trim());
    assert.deepEqual(deliveredActionLabels, [], 'DELIVERED delivery popup has no Cancel Delivery button');
    assert.equal(deliveredDialog.querySelector('button[aria-label="Cancel Delivery"]'), null);
    await act(async () => host.querySelector('[role="dialog"] [aria-label="Close Delivery details"]').click());

    // Verify Delivery status filter separates Pickup vs Pickup Draft vs Delivered delivery trips
    trips.push(
      {
        id: 104,
        deliveryNumber: 'PKP-LIVE-06',
        deliveryType: 'PICKUP',
        pickupName: 'Saman Buyer',
        vehicleNumber: 'WP-PKP-111',
        scheduledDate: '2026-11-29',
        status: 'DELIVERED',
        totalAmount: 1500,
        invoices: [],
      },
      {
        id: 105,
        deliveryNumber: 'PKP-DRAFT-07',
        deliveryType: 'PICKUP',
        pickupName: 'Draft Pickup Person',
        vehicleNumber: 'WP-PKP-222',
        scheduledDate: '2026-11-29',
        status: 'DRAFT',
        totalAmount: 500,
        invoices: [],
      }
    );
    await act(async () => host.querySelector('button[aria-label="Refresh Delivery Trips"]').click());

    const selectDeliveryStatusFilter = async label => {
      await act(async () => host.querySelector('button[role="combobox"][aria-label="Delivery status"]').click());
      await act(async () => [...document.querySelectorAll('[aria-label="Delivery status options"] [role="option"]')].find(o => o.textContent.trim() === label).click());
    };
    await selectDeliveryStatusFilter('Pickup');
    let filteredTableText = host.querySelector('table[aria-label="Delivery Trips"] tbody').textContent;
    assert.match(filteredTableText, /PKP-LIVE-06/, 'Pickup filter includes completed Pickup');
    assert.doesNotMatch(filteredTableText, /PKP-DRAFT-07|DEL-DELV-05/, 'Pickup filter excludes Pickup drafts and Delivered deliveries');

    await selectDeliveryStatusFilter('Delivered');
    filteredTableText = host.querySelector('table[aria-label="Delivery Trips"] tbody').textContent;
    assert.match(filteredTableText, /DEL-DELV-05/, 'Delivered filter includes delivered delivery trips');
    assert.doesNotMatch(filteredTableText, /PKP-LIVE-06|PKP-DRAFT-07/, 'Delivered filter excludes Pickup records');
  } finally {
    await act(async () => new Promise(resolve => setTimeout(resolve, 5100)));
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});
