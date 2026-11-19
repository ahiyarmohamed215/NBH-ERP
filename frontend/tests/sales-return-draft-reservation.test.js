import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {Window} from 'happy-dom';
import {createServer} from 'vite';

const setup = async (callback) => {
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
  const {default: SalesReturnWorkspace} = await server.ssrLoadModule('/src/components/SalesReturnWorkspace.jsx');
  const {ToastProvider} = await server.ssrLoadModule('/src/context/ToastContext.jsx');

  customerApi.getAll = async () => ({data: [{id: 1, name: 'Metro Transport', customerCode: 'C-01'}]});
  salesReturnApi.getReasons = async () => ({data: [{id: 1, name: 'Wrong item'}]});
  salesReturnApi.searchProducts = async () => ({data: []});

  let requestedParams = null;
  salesReturnApi.eligibleLines = async (params) => {
   requestedParams = params;
   // Simulating 10 units originally, with 4 units already drafted in another draft -> 6 units available
   return {
    data: [
     {
      invoiceItemId: 101,
      invoiceId: 50,
      invoiceNumber: 'INV-0050',
      invoiceDate: '2026-11-10',
      productId: 77,
      productSku: 'SKU-77',
      productName: 'Alternator Heavy Duty',
      soldQuantity: 10,
      availableQuantity: 6,
      unitPrice: 1000,
      posDiscountRate: 0,
      posDiscountAmount: 0,
      invoiceDiscountRate: 0,
      cashDiscountRate: 0,
      netUnitAmount: 1000
     }
    ]
   };
  };

  const get = (label) => host.querySelector(`[aria-label="${label}"]`);
  const fill = async (label, value) => act(async () => {
   const input = get(label);
   Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
   input.dispatchEvent(new window.Event('input', {bubbles: true}));
  });
  const choose = async (label, value) => {
   await act(async () => get(label).click());
   await act(async () => document.querySelector(`[role="option"][data-value="${value}"]`).click());
  };

  const button = (text) => [...host.querySelectorAll('button')].find(b => b.textContent.trim().includes(text));

  const render = async (props = {}) => {
   await act(async () => {
    root.render(
     React.createElement(ToastProvider, null,
      React.createElement(SalesReturnWorkspace, {
       initialCustomerId: 1,
       onClose: () => {},
       onSaved: () => {},
       onDraftSaved: () => {},
       ...props
      })
     )
    );
   });
  };

  await callback({host, salesReturnApi, get, fill, choose, button, render, getRequestedParams: () => requestedParams});
 } finally {
  await act(async () => root.unmount());
  await server.close();
  await window.happyDOM.close();
  for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
 }
};

test('SalesReturnWorkspace passes draftId when editing a draft and displays reduced available quantity for new draft', async () => {
 await setup(async ({host, get, fill, choose, button, render, getRequestedParams}) => {
  // 1. Initial render for a new draft/return: draftId must be undefined
  await render();
  assert.equal(String(getRequestedParams().customerId), '1');
  assert.equal(getRequestedParams().draftId, undefined, 'New return should not pass draftId');

  // Select the product
  await act(async () => get('Search returned product').focus());
  const option = [...document.querySelectorAll('[role="option"]')].find(node => node.textContent.includes('Alternator'));
  assert.ok(option, 'Alternator should be listed in available invoiced products');
  await act(async () => option.click());

  // 2. Entering 8 units (exceeding available 6) must be blocked
  await fill('Return quantity', '8');
  await choose('Sales return reason', 'Wrong item');
  await act(async () => button('Add Product').click());

  const notice = host.querySelector('.sales-return-notice, .sales-return-quantity-warning');
  assert.ok(notice, 'Should display entry warning notice');
  assert.match(notice.textContent, /Only 6 units/, 'Must prevent adding more than remaining available units');

  // 3. Entering 4 units (within available 6) succeeds
  await fill('Return quantity', '4');
  await act(async () => button('Add Product').click());
  const rows = host.querySelectorAll('.sales-return-product-table tbody tr');
  assert.equal(rows.length, 1);
  assert.match(rows[0].textContent, /Alternator Heavy Duty.*4/);
 });
});

test('SalesReturnWorkspace passes initialReturn.id as draftId when reopening a draft so it retains its own quantities', async () => {
 await setup(async ({render, getRequestedParams}) => {
  const initialReturn = {
   id: 88,
   status: 'DRAFT',
   customerId: 1,
   returnDate: '2026-11-15',
   reason: 'Wrong item',
   items: [
    {
     productId: 77,
     productName: 'Alternator Heavy Duty',
     productSku: 'SKU-77',
     quantity: 4,
     conditionType: 'RESTOCKABLE',
     reason: 'Wrong item',
     unitPrice: 1000,
     totalAmount: 4000
    }
   ]
  };

  await render({initialReturn});
  assert.equal(String(getRequestedParams().customerId), '1');
  assert.equal(getRequestedParams().draftId, 88, 'Reopening draft must pass draftId so draft does not reduce from itself');
 });
});
