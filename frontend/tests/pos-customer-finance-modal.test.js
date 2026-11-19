import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React, {act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

const frontendRoot = path.resolve(import.meta.dirname, '..');

async function fixture(run) {
  const window = new Window();
  window.HTMLDialogElement.prototype.showModal ||= function () { this.open = true; };
  window.HTMLDialogElement.prototype.close ||= function () { this.open = false; };
  Object.assign(globalThis, {window, document: window.document, localStorage: window.localStorage, IS_REACT_ACT_ENVIRONMENT: true});
  const {createRoot} = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const server = await createServer({server: {middlewareMode: true, hmr: false}, appType: 'custom', optimizeDeps: {noDiscovery: true, include: []}});
  try { await run({root, server}); }
  finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const name of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[name];
  }
}

test('POS advance popup lists advance vouchers, usage, available amounts and status', () => fixture(async ({root, server}) => {
  const {default: PosCustomerFinanceModal} = await server.ssrLoadModule('/src/components/PosCustomerFinanceModal.jsx');
  const {paymentApi, salesApi} = await server.ssrLoadModule('/src/api/apiClient.js');
  let requested;
  paymentApi.search = async params => {
    requested = params;
    return {data: {content: [
      {id: 1, customerId: 101, paymentType: 'ADVANCE', voucherNo: 'ADV-0001', paymentDate: '2026-11-10', paymentMethod: 'BANK_TRANSFER', sourceInvoiceNumber: 'INV-0042', sourceInvoiceAmount: 50000, sourcePaymentNumber: 'PAY-0042', collectedAmount: 65000, amount: 15000, allocatedAmount: 6000, availableAmount: 9000, status: 'COMPLETED'},
      {id: 2, customerId: 101, paymentType: 'ADVANCE', paymentNumber: 'ADV-0002', paymentDate: '2026-11-11', paymentMethod: 'CASH', amount: 1000, availableAmount: 1000, status: 'COMPLETED'},
      {id: 3, customerId: 999, paymentType: 'ADVANCE', paymentNumber: 'OTHER', amount: 5000},
    ]}};
  };
  salesApi.getCustomerAccount = async () => ({data: {outstandingBalance: 2000, advanceBalance: 12000}});

  await act(async () => root.render(React.createElement(PosCustomerFinanceModal, {
    isOpen: true,
    mode: 'ADVANCE',
    customer: {id: 101, name: 'Supermart', customerCode: 'C-101'},
    onClose() {},
  })));

  assert.deepEqual(requested, {customerId: 101, paymentType: 'ADVANCE', sort: 'paymentDate,desc'});
  const dialog = document.querySelector('.pos-advance-dialog');
  assert.ok(dialog);
  assert.match(dialog.textContent, /Advance Balance/);
  assert.match(dialog.querySelector('.pos-out-finances').textContent, /Available Advance.*10,000.00.*Outstanding.*0.00/);
  assert.match(dialog.textContent, /ADV-0001.*INV-0042.*Receipt: PAY-0042.*10\/11\/2026.*50,000.00.*65,000.00.*15,000.00.*6,000.00.*9,000.00.*COMPLETED/s);
  assert.match(dialog.textContent, /ADV-0002.*Direct advance/s);
  assert.doesNotMatch(dialog.textContent, /OTHER/);
  assert.equal(dialog.querySelectorAll('thead th').length, 9);
}));

test('POS credit-limit popup has a clear empty state and customer-account action', () => fixture(async ({root, server}) => {
  const {default: PosCustomerFinanceModal} = await server.ssrLoadModule('/src/components/PosCustomerFinanceModal.jsx');
  const {salesApi} = await server.ssrLoadModule('/src/api/apiClient.js');
  salesApi.getCustomerAccount = async () => ({data: {outstandingBalance: 4200, advanceBalance: 0}});
  let configured = false;

  await act(async () => root.render(React.createElement(PosCustomerFinanceModal, {
    isOpen: true,
    mode: 'CREDIT_LIMIT',
    customer: {id: 101, name: 'Supermart', creditLimit: 0},
    canManageCredit: true,
    onConfigureCredit: () => { configured = true; },
    onClose() {},
  })));

  const dialog = document.querySelector('.pos-credit-dialog');
  assert.match(dialog.textContent, /Credit Limit.*No credit limit assigned/s);
  assert.match(dialog.querySelector('.pos-out-finances').textContent, /Approved Limit.*Not assigned.*Outstanding Bal.*4,200.00/s);
  assert.match(dialog.querySelector('.pos-credit-empty-balance').textContent, /Current outstanding balance.*4,200.00/s);
  const action = [...dialog.querySelectorAll('button')].find(button => button.textContent.includes('Set Credit Limit'));
  assert.ok(action);
  assert.equal(action.disabled, false);
  await act(async () => action.click());
  assert.equal(configured, true);
}));

test('POS credit-limit popup explains used and available balances visually', () => fixture(async ({root, server}) => {
  const {default: PosCustomerFinanceModal} = await server.ssrLoadModule('/src/components/PosCustomerFinanceModal.jsx');
  const {salesApi} = await server.ssrLoadModule('/src/api/apiClient.js');
  salesApi.getCustomerAccount = async () => ({data: {outstandingBalance: 42000, advanceBalance: 0}});

  await act(async () => root.render(React.createElement(PosCustomerFinanceModal, {
    isOpen: true,
    mode: 'CREDIT_LIMIT',
    customer: {id: 202, name: 'City Stores', creditLimit: 100000},
    canManageCredit: true,
    onConfigureCredit() {},
    onClose() {},
  })));

  const dialog = document.querySelector('.pos-credit-dialog');
  assert.match(dialog.textContent, /Healthy.*58,000.00 available.*42%.*Outstanding.*42,000.00.*Available.*58,000.00/s);
  assert.match(dialog.querySelector('.pos-credit-equation').textContent, /Approved limit.*100,000.00.*Outstanding balance.*42,000.00.*Credit balance.*58,000.00/s);
  const meter = dialog.querySelector('[role="meter"]');
  assert.equal(meter.getAttribute('aria-valuenow'), '42');
  assert.equal(meter.querySelector('.pos-credit-track-used').style.width, '42%');
}));

test('POS wires outstanding, advance and credit limit to separate actions', () => {
  const pos = fs.readFileSync(path.join(frontendRoot, 'src/views/PosView.jsx'), 'utf8');
  const hub = fs.readFileSync(path.join(frontendRoot, 'src/views/InvoicingHub.jsx'), 'utf8');
  assert.match(pos, /setAccountModal\(customerPosition\.isAdvance \? 'ADVANCE' : 'OUTSTANDING'\)/);
  assert.match(pos, /setAccountModal\('CREDIT_LIMIT'\)/);
  assert.match(pos, /onNavigate\?\.\('customers', 'list', '', \{publicId:/);
  assert.match(hub, /<PosView[\s\S]*onNavigate=\{onNavigate\}/);
});
