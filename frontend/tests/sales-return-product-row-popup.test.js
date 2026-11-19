import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {Window} from 'happy-dom';
import {createServer} from 'vite';

test('SR product popup displays single product details, badges, and management buttons like supplier popup', async () => {
 const window = new Window();
 Object.assign(globalThis, {window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true});
 const {createRoot} = await import('react-dom/client');
 const host = document.createElement('div');
 document.body.append(host);
 const root = createRoot(host);

 const server = await createServer({
  server: {middlewareMode: true, hmr: false},
  appType: 'custom',
  optimizeDeps: {noDiscovery: true, include: []}
 });

 try {
  const {default: SalesReturnProductModal} = await server.ssrLoadModule('/src/components/SalesReturnProductModal.jsx');

  let editedProduct = null;
  let cancelledRecord = null;
  let printedRecord = null;
  let creditPart = null;
  let fullReturnOpened = false;

  const item = {
   id: 101,
   productId: 55,
   productName: 'Brake Disc Pro',
   productSku: 'BDP-55',
   quantity: 2,
   unitOfMeasure: 'pcs',
   unitPrice: 4500,
   originalUnitPrice: 5000,
   grossAmount: 10000,
   posPercentageDiscount: 500,
   posAmountDiscount: 100,
   invoiceDiscount: 200,
   cashDiscount: 200,
   taxAmount: 0,
   totalAmount: 9000,
   conditionType: 'RESTOCKABLE',
   reason: 'Customer ordered wrong model',
   invoiceNumber: 'INV-2026-0099',
   invoiceId: 99,
   isRestocked: true
  };

  const record = {
   id: 12,
   returnNumber: 'SR-2026-0012',
   status: 'GOOD_RETURN',
   settlementStatus: 'CREDIT_AVAILABLE',
   customerId: 7,
   customerName: 'Apex Motors Ltd',
   customerCode: 'CUST-007',
   returnDate: '2026-11-15',
   warehouseName: 'Main Warehouse',
   availableCredit: 9000,
   creditNoteId: 44,
   items: [item]
  };

  await act(async () => {
   root.render(
    React.createElement(SalesReturnProductModal, {
     record,
     item,
     canManage: true,
     canApply: true,
     onClose: () => {},
     onPrint: () => { printedRecord = record; },
     onEdit: (it) => { editedProduct = it; },
     onCancel: () => { cancelledRecord = record; },
     onApplyCredit: (part) => { creditPart = part; },
     onViewFull: () => { fullReturnOpened = true; }
    })
   );
  });

  // Verify modal exists with RecordDetailsModal structure
  const modal = host.querySelector('.master-details-modal.sr-product-modal');
  assert.ok(modal, 'Modal should render with master-details-modal and sr-product-modal classes');

  // Verify Title and Subtitle
  const title = modal.querySelector('.erp-dialog-title');
  assert.equal(title.textContent, 'Brake Disc Pro');

  const meta = modal.querySelector('.master-details-meta');
  assert.match(meta.textContent, /SR-2026-0012/);

  // Verify badges in header (Condition and Settlement status)
  const badges = modal.querySelectorAll('.sr-product-modal-badges .erp-status-badge');
  assert.equal(badges.length, 2, 'Should display Condition and Settlement status badges');
  assert.match(badges[0].textContent, /Good Return/);
  assert.match(badges[1].textContent, /Credit Available/);

  // Verify details grid items
  const detailsGrid = modal.querySelector('.master-details-grid');
  assert.ok(detailsGrid, 'Details grid should be present');
  const dts = [...detailsGrid.querySelectorAll('dt')].map(node => node.textContent.trim());
  const dds = [...detailsGrid.querySelectorAll('dd')].map(node => node.textContent.trim());

  assert.ok(dts.includes('Product'));
  assert.ok(dts.includes('Product code / SKU'));
  assert.ok(dts.includes('Quantity'));
  assert.ok(dts.includes('Unit price'));
  assert.ok(dts.includes('Discount'));
  assert.ok(dts.includes('Return amount'));
  assert.ok(dts.includes('Customer'));
  assert.ok(dts.includes('Source invoice'));
  assert.ok(dts.includes('Reason'));

  const skuIndex = dts.indexOf('Product code / SKU');
  assert.equal(dds[skuIndex], 'BDP-55');

  const qtyIndex = dts.indexOf('Quantity');
  assert.equal(dds[qtyIndex], '2 pcs');

  const returnAmtIndex = dts.indexOf('Return amount');
  assert.match(dds[returnAmtIndex], /9,000\.00/);

  const customerIndex = dts.indexOf('Customer');
  assert.equal(dds[customerIndex], 'Apex Motors Ltd');

  const reasonIndex = dts.indexOf('Reason');
  assert.equal(dds[reasonIndex], 'Customer ordered wrong model');

  // Verify buttons in action bar: Edit and Cancel only; Apply Credit and View Full Return removed
  const actionButtons = modal.querySelectorAll('.sr-product-modal-actions button');
  const actionTexts = [...actionButtons].map(btn => btn.textContent.trim());

  assert.ok(actionTexts.some(t => t.includes('Edit Return')), 'Should have Edit Return button');
  assert.ok(actionTexts.some(t => t.includes('Cancel Return')), 'Should have Cancel Return button');
  assert.equal(actionTexts.some(t => t.includes('Apply Credit')), false, 'Apply Credit must be removed from popup view');
  assert.equal(actionTexts.some(t => t.includes('View Full Return')), false, 'View Full Return must be removed from popup view');

  // Verify clicking Edit triggers onEdit
  const editBtn = [...actionButtons].find(btn => btn.textContent.includes('Edit Return'));
  await act(async () => editBtn.click());
  assert.equal(editedProduct.productId, 55, 'Edit button should pass the product item');

  // Verify clicking Cancel triggers onCancel
  const cancelBtn = [...actionButtons].find(btn => btn.textContent.includes('Cancel Return'));
  await act(async () => cancelBtn.click());
  assert.equal(cancelledRecord.id, 12, 'Cancel button should pass the record');

  // Verify footer Print button
  const printBtn = modal.querySelector('.master-details-print-btn');
  assert.ok(printBtn, 'Print button should be in footer');
  await act(async () => printBtn.click());
  assert.equal(printedRecord.id, 12, 'Print button should trigger onPrint');

 } finally {
  await act(async () => root.unmount());
  await server.close();
  await window.happyDOM.close();
  for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
 }
});

test('SalesReturnsPage has Condition filter after Status filter and Reason is removed from table', async () => {
 const window = new Window();
 Object.assign(globalThis, {window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true});
 const {createRoot} = await import('react-dom/client');
 const host = document.createElement('div');
 document.body.append(host);
 const root = createRoot(host);

 const server = await createServer({
  server: {middlewareMode: true, hmr: false},
  appType: 'custom',
  optimizeDeps: {noDiscovery: true, include: []}
 });

 try {
  const {salesReturnApi} = await server.ssrLoadModule('/src/api/apiClient.js');
  const returnsData = [
   {
    id: 1,
    returnNumber: 'SR-001',
    status: 'GOOD_RETURN',
    settlementStatus: 'CREDIT_AVAILABLE',
    customerName: 'Customer A',
    customerCode: 'CA',
    customerAddress: '42 Galle Road, Colombo',
    returnDate: '2026-11-15',
    totalAmount: 1000,
    items: [
     {id: 11, productId: 1, productName: 'Spark Plug', quantity: 2, unitPrice: 500, totalAmount: 1000, conditionType: 'RESTOCKABLE', reason: 'Excess stock'}
    ]
   },
   {
    id: 2,
    returnNumber: 'SR-002',
    status: 'DAMAGED',
    settlementStatus: 'CREDIT_AVAILABLE',
    customerName: 'Customer B',
    customerCode: 'CB',
    returnDate: '2026-11-15',
    totalAmount: 2500,
    items: [
     {id: 21, productId: 2, productName: 'Oil Filter Broken', quantity: 1, unitPrice: 2500, totalAmount: 2500, conditionType: 'DAMAGED', reason: 'Cracked casing'}
    ]
   },
   {
    id: 3,
    returnNumber: 'SR-003',
    status: 'MIXED',
    customerName: 'Customer C',
    customerCode: 'CC',
    returnDate: '2026-11-15',
    totalAmount: 3500,
    items: [
     {id: 31, productId: 3, productName: 'Brake Pad Good', quantity: 1, unitPrice: 2000, totalAmount: 2000, conditionType: 'RESTOCKABLE', reason: 'Wrong part'},
     {id: 32, productId: 4, productName: 'Brake Pad Damaged', quantity: 1, unitPrice: 1500, totalAmount: 1500, conditionType: 'DAMAGED', reason: 'Worn out'}
    ]
   }
  ];

  salesReturnApi.search = async () => ({data: returnsData});
  salesReturnApi.getById = async (id) => ({data: returnsData.find(r => r.id === id) || returnsData[0]});

  const {default: SalesReturnsPage} = await server.ssrLoadModule('/src/views/SalesReturnsPage.jsx');
  const {ToastProvider} = await server.ssrLoadModule('/src/context/ToastContext.jsx');
  const {AuthProvider} = await server.ssrLoadModule('/src/context/AuthContext.jsx');

  await act(async () => {
   root.render(
    React.createElement(AuthProvider, {initialUser: {id: 1, roles: ['ROLE_ADMIN']}},
     React.createElement(ToastProvider, null,
      React.createElement(SalesReturnsPage, null)
     )
    )
   );
  });

  // Verify Table Headers: Exact requested column order without Reason
  const ths = [...host.querySelectorAll('thead th')].map(node => node.textContent.trim());
  assert.deepEqual(ths, ['Return number', 'Customer', 'Product', 'Return amount', 'Date', 'Condition', 'Status', 'Actions']);
  assert.equal(ths.includes('Reason'), false, 'Reason column MUST NOT be present in table headers');

  // Verify Customer column displays name and address like on hold bill customer column
  const customerCells = [...host.querySelectorAll('tbody tr td:nth-child(2)')];
  assert.ok(customerCells.length >= 1);
  const cellWithAddress = customerCells.find(td => td.querySelector('.onhold-customer-address'));
  assert.ok(cellWithAddress, 'At least one customer cell should display address');
  assert.match(cellWithAddress.querySelector('span').textContent, /Customer A/);
  assert.equal(cellWithAddress.querySelector('.onhold-customer-address').textContent, '42 Galle Road, Colombo');

  // Verify Filters: Status filter followed by Condition filter
  const statusTrigger = host.querySelector('button[aria-label="Sales return status"]');
  assert.ok(statusTrigger, 'Status filter trigger button should exist');

  const conditionTrigger = host.querySelector('button[aria-label="Sales return condition"]');
  assert.ok(conditionTrigger, 'Condition filter trigger button should exist');
  assert.equal(conditionTrigger.textContent.trim(), 'All Conditions');

  // Initially: 4 rows (1 for SR-001, 1 for SR-002, 2 for SR-003 multi-product)
  const getProductCells = () => [...host.querySelectorAll('tbody tr')].map(tr => tr.children[2]?.textContent.trim());
  assert.equal(getProductCells().length, 4, 'Should show 4 product rows initially');

  // Open condition filter popup and choose DAMAGED
  await act(async () => conditionTrigger.click());
  const damagedOption = document.querySelector('button[role="option"][data-value="DAMAGED"]');
  assert.ok(damagedOption, 'Damaged option should exist in popup');
  await act(async () => damagedOption.click());

  const damagedProducts = getProductCells();
  assert.equal(damagedProducts.length, 2, 'Should only show 2 damaged product rows');
  assert.ok(damagedProducts.includes('Oil Filter Broken'));
  assert.ok(damagedProducts.includes('Brake Pad Damaged'));
  assert.equal(damagedProducts.includes('Spark Plug'), false);

  // Open condition filter popup and choose Good Return
  await act(async () => conditionTrigger.click());
  const goodOption = document.querySelector('button[role="option"][data-value="GOOD_RETURN"]');
  assert.ok(goodOption, 'Good Return option should exist in popup');
  await act(async () => goodOption.click());

  const goodProducts = getProductCells();
  assert.equal(goodProducts.length, 2, 'Should only show 2 good return product rows');
  assert.ok(goodProducts.includes('Spark Plug'));
  assert.ok(goodProducts.includes('Brake Pad Good'));
  assert.equal(goodProducts.includes('Oil Filter Broken'), false);

 } finally {
  await act(async () => root.unmount());
  await server.close();
  await window.happyDOM.close();
  for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
 }
});

test('SalesReturnsPage places newly created sales return on top in order', async () => {
 const window = new Window();
 Object.assign(globalThis, {window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true});
 const {createRoot} = await import('react-dom/client');
 const host = document.createElement('div');
 document.body.append(host);
 const root = createRoot(host);

 const server = await createServer({
  server: {middlewareMode: true, hmr: false},
  appType: 'custom',
  optimizeDeps: {noDiscovery: true, include: []}
 });

 try {
  const {salesReturnApi, customerApi} = await server.ssrLoadModule('/src/api/apiClient.js');
  let currentReturns = [
   {
    id: 10,
    returnNumber: 'SR-010',
    status: 'GOOD_RETURN',
    settlementStatus: 'CREDIT_AVAILABLE',
    customerName: 'Customer Alpha',
    returnDate: '2026-11-10',
    totalAmount: 1000,
    items: [{id: 101, productId: 1, productName: 'Old Product A', quantity: 1, unitPrice: 1000, totalAmount: 1000, conditionType: 'RESTOCKABLE'}]
   },
   {
    id: 20,
    returnNumber: 'SR-020',
    status: 'GOOD_RETURN',
    settlementStatus: 'CREDIT_AVAILABLE',
    customerName: 'Customer Beta',
    returnDate: '2026-11-12',
    totalAmount: 2000,
    items: [{id: 102, productId: 2, productName: 'Old Product B', quantity: 1, unitPrice: 2000, totalAmount: 2000, conditionType: 'RESTOCKABLE'}]
   }
  ];

  salesReturnApi.search = async () => ({data: currentReturns});
  salesReturnApi.getReasons = async () => ({data: [{id: 1, name: 'Defective'}]});
  salesReturnApi.eligibleLines = async () => ({data: []});
  customerApi.getAll = async () => ({data: [{id: 1, name: 'Customer Gamma'}]});

  const {default: SalesReturnsPage} = await server.ssrLoadModule('/src/views/SalesReturnsPage.jsx');
  const {ToastProvider} = await server.ssrLoadModule('/src/context/ToastContext.jsx');
  const {AuthProvider} = await server.ssrLoadModule('/src/context/AuthContext.jsx');

  const pageRef = React.createRef();

  await act(async () => {
   root.render(
    React.createElement(AuthProvider, {initialUser: {id: 1, roles: ['ROLE_ADMIN']}},
     React.createElement(ToastProvider, null,
      React.createElement(SalesReturnsPage, {ref: pageRef})
     )
    )
   );
  });

  // Initially: highest ID (20) should be on top
  const getTopReturnNumber = () => host.querySelector('tbody tr td:first-child')?.textContent.trim();
  assert.equal(getTopReturnNumber(), 'SR-020', 'SR-020 (id: 20) should be on top initially');

  // Verify that even if backend search returns out-of-order items, client sorts newest first
  const outOfOrderReturns = [
   {
    id: 5,
    returnNumber: 'SR-005',
    status: 'GOOD_RETURN',
    customerName: 'Customer X',
    returnDate: '2026-11-01',
    totalAmount: 500,
    items: [{id: 51, productId: 5, productName: 'Part 5', quantity: 1, unitPrice: 500, totalAmount: 500, conditionType: 'RESTOCKABLE'}]
   },
   {
    id: 99,
    returnNumber: 'SR-099-NEW',
    status: 'GOOD_RETURN',
    customerName: 'Customer Gamma',
    returnDate: '2026-11-15',
    totalAmount: 5000,
    items: [{id: 991, productId: 9, productName: 'Brand New Product', quantity: 5, unitPrice: 1000, totalAmount: 5000, conditionType: 'RESTOCKABLE'}]
   },
   {
    id: 30,
    returnNumber: 'SR-030',
    status: 'GOOD_RETURN',
    customerName: 'Customer Y',
    returnDate: '2026-11-14',
    totalAmount: 1500,
    items: [{id: 301, productId: 3, productName: 'Part 30', quantity: 1, unitPrice: 1500, totalAmount: 1500, conditionType: 'RESTOCKABLE'}]
   }
  ];

  salesReturnApi.search = async () => ({data: outOfOrderReturns});

  // Click refresh button in directory to reload
  const refreshBtn = host.querySelector('button[aria-label="Refresh Sales Returns"]');
  assert.ok(refreshBtn, 'Refresh button should exist');
  await act(async () => refreshBtn.click());

  // Newly created SR-099-NEW (id: 99) MUST be on the very top of the table
  assert.equal(getTopReturnNumber(), 'SR-099-NEW', 'Newly created return SR-099-NEW must be at the very top of the table in order');

  // Verify order of all rows: 99, 30, 5
  const returnNumbers = [...host.querySelectorAll('tbody tr')].map(tr => tr.querySelector('td:first-child')?.textContent.trim());
  assert.deepEqual(returnNumbers, ['SR-099-NEW', 'SR-030', 'SR-005'], 'Table rows must be ordered newest first');

  // Ensure no full return modal is opened over the table
  assert.equal(host.querySelector('.master-details-modal.sr-product-modal'), null);
  assert.equal(document.querySelector('[aria-label="Sales Return details"]'), null);

 } finally {
  await act(async () => root.unmount());
  await server.close();
  await window.happyDOM.close();
  for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
 }
});
