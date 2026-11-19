import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {Window} from 'happy-dom';
import {createServer} from 'vite';

test('sales return with DELIVERED delivery can be edited without transit error', async () => {
 const window = new Window();
 Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
 const { createRoot } = await import('react-dom/client');
 const host = document.createElement('div');
 document.body.append(host);
 const root = createRoot(host);
 const server = await createServer({
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] }
 });

 try {
  const { customerApi, salesReturnApi } = await server.ssrLoadModule('/src/api/apiClient.js');
  const { default: Workspace } = await server.ssrLoadModule('/src/components/SalesReturnWorkspace.jsx');

  customerApi.getAll = async () => ({
   data: [{ id: 1, name: 'Delivered Customer', address: '45 Galle Rd' }]
  });

  // deliveryOptions returns empty because no active IN_TRANSIT trips exist
  salesReturnApi.deliveryOptions = async () => ({ data: [] });
  salesReturnApi.getReasons = async () => ({ data: [{ id: 1, name: 'Damaged packaging' }] });

  // eligibleLines succeeds even with DELIVERED delivery
  salesReturnApi.eligibleLines = async ({ customerId, deliveryId }) => {
   assert.equal(Number(customerId), 1);
   assert.equal(deliveryId, undefined);
   return {
    data: [{
     invoiceId: 10,
     invoiceItemId: 101,
     invoiceNumber: 'INV-10',
     invoiceDate: '2026-11-01',
     productId: 99,
     productName: 'Biscuits',
     productSku: 'BIS-01',
     availableQuantity: 8,
     unitPrice: 200,
     posDiscountRate: 0,
     netUnitAmount: 200
    }]
   };
  };

  let updateCalled = false;
  let updatePayload = null;
  salesReturnApi.update = async (id, payload) => {
   updateCalled = true;
   updatePayload = payload;
   return {
    data: {
     id,
     returnNumber: 'SR-2026-0042',
     totalAmount: 400,
     condition: 'RESTOCKABLE',
     settlementStatus: 'CREDIT_AVAILABLE'
    }
   };
  };

  const initialReturn = {
   id: 42,
   returnNumber: 'SR-2026-0042',
   customerId: 1,
   customerName: 'Delivered Customer',
   deliveryId: 42,
   deliveryNumber: 'DEL-0042',
   deliveryStatus: 'DELIVERED',
   invoiceId: 10,
   invoiceNumber: 'INV-10',
   reason: 'Customer return',
   returnDate: '2026-11-06',
   totalAmount: 400,
   items: [{
    invoiceItemId: 101,
    productId: 99,
    productName: 'Biscuits',
    productSku: 'BIS-01',
    quantity: 2,
    unitPrice: 200,
    totalAmount: 400,
    conditionType: 'RESTOCKABLE',
    reason: 'Customer return'
   }]
  };

  let savedData = null;
  await act(async () => {
   root.render(React.createElement(Workspace, {
    initialCustomerId: 1,
    initialDeliveryId: 42,
    initialReturn,
    onClose: () => {},
    onSaved: data => { savedData = data; }
   }));
  });

  // Verify header indicates editing
  assert.match(host.textContent, /Edit Sales Return: SR-2026-0042/);

  // Verify NO error regarding missing In Transit delivery
  assert.doesNotMatch(host.textContent, /no In Transit delivery/);
  assert.doesNotMatch(host.textContent, /Select an In Transit delivery/);

  // Verify initial return item is pre-loaded in table
  const rows = host.querySelectorAll('.sales-return-items tbody tr');
  assert.equal(rows.length, 1);
  assert.match(rows[0].textContent, /Biscuits/);
  assert.match(rows[0].textContent, /BIS-01/);
  assert.match(rows[0].textContent, /Good Return/);

  // Verify button is "Update Return"
  const submitBtn = [...host.querySelectorAll('button')].find(b => b.textContent.trim().includes('Update Return'));
  assert.ok(submitBtn, 'Submit button says Update Return');
  assert.equal(submitBtn.disabled, false, 'Update Return is not disabled');

  // Submit the update
  await act(async () => {
   document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  });

  assert.equal(updateCalled, true, 'update API called');
  assert.equal(updatePayload.lines.length, 1);
  assert.equal(updatePayload.lines[0].productId, 99);
  assert.equal(updatePayload.lines[0].quantity, 2);
  assert.ok(savedData, 'onSaved callback was executed');
 } finally {
  await act(async () => root.unmount());
  await server.close();
  await window.happyDOM.close();
  for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
 }
});
