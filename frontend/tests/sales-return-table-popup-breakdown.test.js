import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {Window} from 'happy-dom';
import {createServer} from 'vite';

test('SR page table popup view displays GRN inspection symbol, gross amount, and full discounts & net return breakdown card', async () => {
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

  const item = {
   id: 201,
   productId: 77,
   productName: 'Clutch Master Cylinder',
   productSku: 'CMC-77',
   quantity: 3,
   unitOfMeasure: 'pcs',
   unitPrice: 3000,
   grossAmount: 9000,
   posPercentageDiscount: 300,
   posAmountDiscount: 150,
   invoiceDiscount: 250,
   cashDiscount: 100,
   totalAmount: 8200,
   conditionType: 'RESTOCKABLE',
   reason: 'Wrong specifications delivered',
   invoiceNumber: 'INV-2026-0555',
   invoiceId: 555,
   invoiceDate: '2026-11-10',
   soldQuantity: 10,
   availableQuantity: 7,
   isRestocked: true
  };

  const record = {
   id: 88,
   returnNumber: 'SR-2026-0088',
   status: 'GOOD_RETURN',
   settlementStatus: 'CREDIT_AVAILABLE',
   customerId: 14,
   customerName: 'Metro Transit Ltd',
   customerCode: 'CUST-014',
   returnDate: '2026-11-16',
   warehouseName: 'Central Depot',
   availableCredit: 8200,
   creditNoteId: 888,
   items: [item]
  };

  await act(async () => {
   root.render(
    React.createElement(SalesReturnProductModal, {
     record,
     item,
     canManage: true,
     onClose: () => {},
     onPrint: () => {},
     onEdit: () => {},
     onCancel: () => {}
    })
   );
  });

  const modal = host.querySelector('.master-details-modal.sr-product-modal');
  assert.ok(modal, 'Modal should render');

  // Verify GRN inspection symbol exists in header
  const symbol = modal.querySelector('.grn-inspection-symbol');
  assert.ok(symbol, 'GRN inspection symbol should be present in header');

  // Verify details grid items include Gross amount, Invoice Date, Invoice Sold Qty, and Qty Available
  const detailsGrid = modal.querySelector('.master-details-grid');
  const dts = [...detailsGrid.querySelectorAll('dt')].map(n => n.textContent.trim());
  const dds = [...detailsGrid.querySelectorAll('dd')].map(n => n.textContent.trim());

  assert.ok(dts.includes('Gross amount'));
  const grossIdx = dts.indexOf('Gross amount');
  assert.match(dds[grossIdx], /9,000\.00/);

  assert.ok(dts.includes('Invoice Date'));
  const invDateIdx = dts.indexOf('Invoice Date');
  assert.equal(dds[invDateIdx], '2026-11-10');

  assert.ok(dts.includes('Invoice Sold Qty'));
  const soldIdx = dts.indexOf('Invoice Sold Qty');
  assert.equal(dds[soldIdx], '10');

  assert.ok(dts.includes('Qty Available in Invoice'));
  const availIdx = dts.indexOf('Qty Available in Invoice');
  assert.equal(dds[availIdx], '7');

  // Verify Discounts & Net Return Breakdown card exists
  const breakdownCard = modal.querySelector('.sr-product-breakdown-card');
  assert.ok(breakdownCard, 'Discounts & Net Return Breakdown card should be present');
  assert.match(breakdownCard.textContent, /Discounts & Net Return Breakdown/i);
  assert.match(breakdownCard.textContent, /Line Discount/i);
  assert.match(breakdownCard.textContent, /Overall Discount/i);
  assert.match(breakdownCard.textContent, /Cash Discount/i);
  assert.match(breakdownCard.textContent, /Total Discount/i);
  assert.match(breakdownCard.textContent, /Net Return Amount/i);
  assert.match(breakdownCard.textContent, /8,200\.00/);

  // Verify View Invoice button in footer
  const viewInvoiceBtn = modal.querySelector('.sales-return-footer-invoice-btn');
  assert.ok(viewInvoiceBtn, 'View Invoice button should be rendered in footer');
  assert.match(viewInvoiceBtn.textContent, /View Invoice/);

 } finally {
  await act(async () => root.unmount());
  await server.close();
  await window.happyDOM.close();
  for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
 }
});
