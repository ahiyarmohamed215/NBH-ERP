import test from 'node:test';
import assert from 'node:assert/strict';
import React,{act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('range dashboard shows load errors, retries and supports read-only refresh without a sync mutation',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,localStorage:window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try {
  const {customerMonthlyRangeApi:api}=await server.ssrLoadModule('/src/api/apiClient.js');let fail=true,loads=0,syncs=0;
  api.getManagerDashboard=async()=>{loads++;if(fail)throw new Error('Unable to load ranges');return {data:{totalActiveCustomers:1,totalElements:1,totalPages:1,customers:[{customerId:1,customerName:'Dashboard customer',customerCode:'CUSTOMER-01',monthlyPurchases:120000,currentRangeCode:'RANGE_1',currentRangeName:'Range 1',remainingAmount:30000,progressPercentage:80,nextRangeName:'Range 2',nextTargetAmount:150000}],configuredRanges:[]}};};
  api.syncMonth=async()=>{syncs++;return {data:null};};
  const {default:Hub}=await server.ssrLoadModule('/src/views/CustomerMonthlyRangeHub.jsx');
  await act(async()=>root.render(React.createElement(Hub,{canEdit:false,salesmen:[{id:1,name:'Staff'}]})));
  assert.ok(host.querySelector('[role="alert"]').textContent.includes('Unable to load ranges'));assert.ok(!host.textContent.includes('No customers found matching'));
  fail=false;await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent==='Retry loading customer ranges').click());
  assert.equal(host.querySelector('[role="alert"]'),null);assert.ok(host.querySelector('tbody').textContent.includes('Dashboard customer'));assert.ok(host.querySelector('tbody').textContent.includes('120,000'));
  assert.ok(host.querySelector('tbody .customer-range-badge'));
  let calculationMonth;
  api.getCustomerProgress=async(id,cart,month)=>{assert.equal(id,1);calculationMonth=month;return {data:{customerId:1,yearMonth:month,monthLabel:'Selected month',invoiceCount:10,reviewedBillTotal:100000,salesReturns:10000,amountAfterReturns:85500,cashDiscountAmount:4500,provisionalCashDiscount:0,invoiceOverallDiscount:0,invoiceCashDiscount:4500,amountBeforeReturns:95500,taxAdjustment:0,monthlyPurchases:85500,currentRangeCode:'RANGE_1',currentRangeName:'Range 1',nextRangeName:'Range 2',nextRangeThreshold:150000,remainingAmount:64500,reviewedBills:[{id:2,number:'HLD-02',date:month+'-01',amount:100000,stage:'INVOICED',invoiceNumber:'INV-02',overallDiscount:0,cashDiscount:4500,taxAdjustment:0,qualifyingAmount:95500}]}};};
  await act(async()=>host.querySelector('[aria-label="View monthly calculation for Dashboard customer"]').click());
  const calculation=host.querySelector('[aria-label="Monthly range calculation"]');
  assert.ok(calculationMonth);assert.match(calculation.textContent,/100,000.00/);assert.match(calculation.textContent,/10,000.00/);assert.match(calculation.textContent,/4,500.00/);assert.match(calculation.textContent,/85,500.00/);assert.match(calculation.textContent,/64,500.00/);
  assert.match(calculation.textContent,/Target left/);assert.match(calculation.textContent,/first completed warehouse review/);assert.match(calculation.textContent,/Actual invoice cash discounts/);assert.match(calculation.querySelector('table').textContent,/INV-02/);assert.match(calculation.querySelector('table').textContent,/95,500.00/);assert.match(calculation.querySelector('table').textContent,/HLD-02/);
  await act(async()=>host.querySelector('[aria-label="Close monthly range calculation"]').click());
  assert.equal(host.querySelector('[aria-label="Monthly range calculation"]'),null);
  assert.ok(host.querySelector('.customer-range-toolbar .employee-directory-toolbar-search-wrapper'), 'Uses Customer List toolbar layout');
  assert.ok(host.querySelector('[aria-label="Customer range date range"]'), 'Includes Date Range picker');
  assert.ok(host.querySelector('[aria-label="Customer status filter"]'), 'Includes All Statuses filter');
  assert.ok(host.querySelector('[aria-label="Print Customer Range Report (A4)"]'), 'Includes Print icon');
  const before=loads;await act(async()=>host.querySelector('[title="Refresh customer ranges"]').click());assert.ok(loads>before);assert.equal(syncs,0);
  await act(async()=>root.render(React.createElement(Hub,{canEdit:true,salesmen:[{id:1,name:'Staff'}]})));await act(async()=>host.querySelector('[title="Synchronize & Recalculate Month"]').click());assert.equal(syncs,1);
  await act(async()=>host.querySelector('[aria-label="Customer status filter"]').click());
  await act(async()=>document.querySelector('[role="option"][data-value="INACTIVE"]').click());
  assert.match(host.querySelector('.sales-table-empty').textContent, /No Customer Ranges Match Your Filters/);
  await act(async()=>host.querySelector('[title="Reset all filters to default"]').click());
  assert.ok(host.querySelector('tbody').textContent.includes('Dashboard customer'));
 } finally {await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
