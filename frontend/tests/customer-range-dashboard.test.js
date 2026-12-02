import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import React,{act} from 'react';
import {createServer} from 'vite';
import {Window} from 'happy-dom';

test('range dashboard shows load errors, retries and supports read-only refresh without a sync mutation',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,localStorage:window.localStorage,IS_REACT_ACT_ENVIRONMENT:true});
 const theme=document.createElement('style');
 theme.textContent=(await Promise.all([
  readFile(new URL('../src/components/ErpTables.css',import.meta.url),'utf8'),
  readFile(new URL('../src/components/PosRangeProgress.css',import.meta.url),'utf8')
 ])).join('\n');
 document.head.append(theme);
 const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try {
  const {customerMonthlyRangeApi:api,salesApi}=await server.ssrLoadModule('/src/api/apiClient.js');let fail=true,loads=0,syncs=0,posCalls=0;
  salesApi.getPosProgress=async()=>{posCalls++;throw new Error('use fallback progress');};
  api.getManagerDashboard=async()=>{loads++;if(fail)throw new Error('Unable to load ranges');return {data:{totalActiveCustomers:1,totalElements:1,totalPages:1,customers:[{customerId:1,customerName:'Dashboard customer',customerCode:'CUSTOMER-01',monthlyPurchases:120000,currentRangeCode:'RANGE_1',currentRangeName:'Range 1',remainingAmount:30000,progressPercentage:80,nextRangeName:'Range 2',nextTargetAmount:150000},{customerId:1,customerName:'Dashboard customer',customerCode:'CUSTOMER-01',monthlyPurchases:120000,currentRangeCode:'RANGE_1',currentRangeName:'Range 1',remainingAmount:30000,progressPercentage:80,nextRangeName:'Range 2',nextTargetAmount:150000}],configuredRanges:[]}};};
  api.syncMonth=async()=>{syncs++;return {data:null};};
  const {default:Hub}=await server.ssrLoadModule('/src/views/CustomerMonthlyRangeHub.jsx');
  await act(async()=>root.render(React.createElement(Hub,{canEdit:false,salesmen:[{id:1,name:'Staff'}]})));
  assert.ok(host.querySelector('[role="alert"]').textContent.includes('Unable to load ranges'));assert.ok(!host.textContent.includes('No customers found matching'));
  fail=false;await act(async()=>[...host.querySelectorAll('button')].find(button=>button.textContent==='Retry loading customer ranges').click());
  assert.equal(host.querySelector('[role="alert"]'),null);assert.equal(host.querySelectorAll('tbody tr').length,1,'Deduplicates identical customerId rows in Customer Range table');assert.ok(host.querySelector('tbody').textContent.includes('Dashboard customer'));assert.ok(host.querySelector('tbody').textContent.includes('120,000'));
  assert.ok(host.querySelector('tbody .customer-range-badge'));
  let calculationMonth;
  api.getCustomerProgress=async(id,cart,month)=>{assert.equal(id,1);calculationMonth=month;return {data:{customerId:1,yearMonth:month,monthLabel:'Selected month',invoiceCount:10,reviewedBillTotal:100000,salesReturns:10000,amountAfterReturns:85500,cashDiscountAmount:4500,provisionalCashDiscount:0,invoiceOverallDiscount:0,invoiceCashDiscount:4500,amountBeforeReturns:95500,taxAdjustment:0,monthlyPurchases:85500,currentRangeCode:'RANGE_1',currentRangeName:'Range 1',nextRangeName:'Range 2',nextRangeThreshold:150000,remainingAmount:64500,reviewedBills:[{id:2,number:'HLD-02',date:month+'-01',amount:60000,stage:'INVOICED',invoiceNumber:'INV-02',overallDiscount:0,cashDiscount:2700,taxAdjustment:0,qualifyingAmount:57300},{id:3,number:'HLD-03',date:month+'-01',amount:40000,stage:'INVOICED',invoiceNumber:'INV-02',overallDiscount:0,cashDiscount:1800,taxAdjustment:0,qualifyingAmount:38200}]}};};
  // Clicking the Print button in ACTIONS prints the customer range report without opening the row popup
  let printedHtml='';
  const origOpen=window.open, origPrint=window.print;
  window.print=()=>{};
  window.open=()=>({closed:false,document:{readyState:'loading',open(){},write(html){printedHtml+=html;},close(){},querySelectorAll(){return [];}},focus(){},print(){}});
  await act(async()=>host.querySelector('[aria-label="Print customer range report for Dashboard customer"]').click());
  window.open=origOpen; window.print=origPrint;
  assert.match(printedHtml,/Dashboard customer/);
  assert.match(printedHtml,/CUSTOMER-01/);
  assert.match(printedHtml,/120,000\.00/);
  assert.match(printedHtml,/Range 1/);
  assert.equal(document.querySelector('[role="dialog"][aria-labelledby="pos-ranges-title"]'),null);
  // Clicking anywhere on the table row opens the POS-style Ranges & Targets calculation popup
  await act(async()=>host.querySelector('tbody tr').click());
  const posPopup=document.querySelector('[role="dialog"][aria-labelledby="pos-ranges-title"]');
  assert.ok(posPopup,'Clicking table row opens POS-style Ranges & Targets popup');
  assert.ok(posCalls>=1);
  assert.ok(calculationMonth);
  assert.match(posPopup.textContent,/Dashboard customer/);
  assert.match(posPopup.textContent,/CUSTOMER-01/);
  assert.match(posPopup.textContent,/Range 1 achieved/);
  assert.match(posPopup.textContent,/64,500\.00/);
  assert.match(posPopup.textContent,/100,000\.00/);assert.match(posPopup.textContent,/10,000\.00/);assert.match(posPopup.textContent,/4,500\.00/);assert.match(posPopup.textContent,/85,500\.00/);
  assert.match(posPopup.querySelector('[aria-label="Warehouse review bills"]').textContent,/Warehouse review bills|No bills/);
  const createdInvoicesTable=posPopup.querySelector('[aria-label="Created invoices"]');
  assert.equal(createdInvoicesTable.querySelectorAll('tbody tr').length,1,'Groups merged source bills into one row per invoice');
  assert.match(createdInvoicesTable.textContent,/INV-02.*LKR 100,000\.00.*LKR 0\.00.*LKR 4,500\.00.*LKR 95,500\.00/s);
  assert.doesNotMatch(createdInvoicesTable.textContent,/HLD-02|HLD-03/);
  assert.equal(posPopup.querySelector('[aria-label="Warehouse review summary"]'),null);
  assert.equal(posPopup.querySelector('[aria-label="Created invoices summary"]'),null);
  const invoiceFooterCells=posPopup.querySelectorAll('[aria-label="Created invoices"] tfoot td');
  assert.equal(invoiceFooterCells[0].textContent.trim(),'Total');
  assert.equal(invoiceFooterCells[0].querySelector('.pos-range-total-label'),null,'Omits pill badge in total row');
  assert.equal(invoiceFooterCells[1].textContent.trim(),'LKR 100,000.00');
  assert.equal(invoiceFooterCells[2].textContent.trim(),'LKR 0.00');
  assert.equal(invoiceFooterCells[3].textContent.trim(),'LKR 4,500.00');
  assert.equal(invoiceFooterCells[4].textContent.trim(),'LKR 95,500.00');
  assert.ok(invoiceFooterCells[1].querySelector('strong') && invoiceFooterCells[4].querySelector('strong'),'Invoice total row bolds amounts');
  assert.equal(window.getComputedStyle(invoiceFooterCells[0]).textAlign,'left');
  assert.equal(window.getComputedStyle(invoiceFooterCells[1]).textAlign,'right');
  assert.equal(window.getComputedStyle(invoiceFooterCells[4]).textAlign,'right');
  assert.equal(window.getComputedStyle(invoiceFooterCells[0]).backgroundColor,'#f0f9ff');
  assert.equal(window.getComputedStyle(invoiceFooterCells[1]).fontWeight,'700');
  const reviewFooterCells=posPopup.querySelectorAll('[aria-label="Warehouse review bills"] tfoot td');
  assert.equal(reviewFooterCells[0].textContent.trim(),'Total');
  assert.equal(reviewFooterCells[0].querySelector('.pos-range-total-label'),null,'Omits pill badge in review total row');
  assert.equal(reviewFooterCells[1].textContent.trim(),'LKR 0.00');
  assert.equal(reviewFooterCells[2].textContent.trim(),'LKR 0.00');
  assert.equal(reviewFooterCells[3].textContent.trim(),'LKR 0.00');
  assert.ok(reviewFooterCells[1].querySelector('strong') && reviewFooterCells[3].querySelector('strong'),'Review total row bolds amounts');
  assert.equal(window.getComputedStyle(reviewFooterCells[0]).textAlign,'left');
  assert.equal(window.getComputedStyle(reviewFooterCells[1]).textAlign,'right');
  assert.equal(window.getComputedStyle(reviewFooterCells[3]).textAlign,'right');
  assert.equal(window.getComputedStyle(reviewFooterCells[0]).backgroundColor,'#f0f9ff');
  assert.equal(window.getComputedStyle(reviewFooterCells[1]).fontWeight,'700');
  assert.ok(posPopup.querySelector('[aria-label="Returns deducted from progress"]'));
  const calcEl=posPopup.querySelector('[aria-label="Calculation totals"]');
  assert.equal(calcEl.textContent,'Warehouse review billsLKR 0.00Created invoicesLKR 95,500.00Subtotal before returnsLKR 95,500.00Less: Sales returns− LKR 10,000.00Qualifying amountLKR 85,500.00');
  assert.equal(window.getComputedStyle(calcEl.parentElement).justifyContent,'flex-end');
  assert.equal(posPopup.querySelector('[aria-label="Find range documents"]'), null, 'Customer Range popup omits Find range documents search bar');
  await act(async()=>posPopup.querySelector('[aria-label="Close ranges"]').click());
  assert.equal(document.querySelector('[role="dialog"][aria-labelledby="pos-ranges-title"]'),null);
  // When salesApi.getPosProgress returns full POS progress (milestones, campaigns, bills & returns), clicking Billed Amount opens it directly
  salesApi.getPosProgress=async({customerId,month})=>{
   assert.equal(customerId,1);
   return {data:{currentRangeName:'Range 1',nextRangeName:'Range 2',highestRange:false,periodStart:`${month}-01`,periodEnd:`${month}-30`,monthlyPurchases:160.5,currentBillAmount:0,projectedMonthlyPurchases:160.5,ranges:[{name:'Range 1',goal:100,completedAmount:160.5},{name:'Range 2',goal:200,completedAmount:160.5}],targets:[{name:'November campaign',startDate:`${month}-01`,endDate:`${month}-30`,milestones:[{name:'Offer goal',goal:200,completedAmount:160.5}],calculation:{reviewedBillTotal:200,invoiceOverallDiscount:10,invoiceCashDiscount:4.5,provisionalCashDiscount:5,taxAdjustment:0,amountBeforeReturns:180.5,salesReturns:20,monthlyPurchases:160.5,reviewedBills:[],salesReturnDocuments:[]}}],calculation:{reviewedBillTotal:200,invoiceOverallDiscount:10,invoiceCashDiscount:4.5,provisionalCashDiscount:5,taxAdjustment:0,amountBeforeReturns:180.5,salesReturns:20,monthlyPurchases:160.5,reviewedBills:[{id:1,number:'HLD-POS',date:`${month}-02`,stage:'WAREHOUSE_REVIEWED',amount:100,cashDiscount:5,qualifyingAmount:95}],salesReturnDocuments:[{id:9,number:'SR-POS',date:`${month}-04`,invoiceNumber:'INV-01',amount:20,condition:'GOOD_RETURN',status:'CREDIT_AVAILABLE'}]}}};
  };
  await act(async()=>host.querySelector('[aria-label="View monthly calculation for Dashboard customer"]').click());
  const directPosPopup=document.querySelector('[role="dialog"][aria-labelledby="pos-ranges-title"]');
  assert.ok(directPosPopup);
  assert.match(directPosPopup.querySelector('[aria-label="Warehouse review bills"]').textContent,/HLD-POS/);
  assert.match(directPosPopup.querySelector('[aria-label="Returns deducted from progress"]').textContent,/SR-POS/);
  assert.ok(directPosPopup.querySelector('[aria-label="Progress calculation"]'),'Displays campaign selector when campaign targets exist');
  await act(async()=>directPosPopup.querySelector('[aria-label="Close ranges"]').click());
  assert.equal(document.querySelector('[role="dialog"][aria-labelledby="pos-ranges-title"]'),null);
  assert.ok(host.querySelector('.customer-range-toolbar .employee-directory-toolbar-search-wrapper'), 'Uses Customer List toolbar layout');
  const monthTrigger=host.querySelector('[aria-label="Customer range month"]');
  assert.ok(monthTrigger, 'Includes MonthFilter picker');
  assert.equal(monthTrigger.textContent.trim(), 'Date Range', 'Customer Range filter button shows Date Range by default while querying current month');
  assert.equal(monthTrigger.classList.contains('has-range'), false, 'Default current-month Date Range button keeps clean unfiltered trigger look');
  assert.equal(host.querySelector('[aria-label="Customer range date range"]'), null, 'Day-based DateRangePicker is replaced');
  await act(async()=>monthTrigger.click());
  const monthPopover=document.querySelector('.month-filter-popover');
  assert.ok(monthPopover, 'Clicking month picker opens month selection dialog');
  assert.ok(monthPopover.querySelector('.date-range-summary'), 'Month picker uses DateRangePicker summary card theme');
  assert.equal(monthPopover.querySelectorAll('.month-filter-cell').length, 12, 'Shows 12 months instead of calendar days');
  await act(async()=>monthPopover.querySelector('[aria-label="Previous year"]').click());
  await act(async()=>monthPopover.querySelector('.month-filter-cell').click());
  assert.ok(monthTrigger.classList.contains('has-range'), 'Selecting another month highlights the Date Range filter');
  assert.notEqual(monthTrigger.textContent.trim(), 'Date Range', 'Selecting another month shows the chosen month');
  await act(async()=>host.querySelector('[title="Reset all filters to default"]').click());
  assert.equal(monthTrigger.textContent.trim(), 'Date Range', 'Reset returns to current month and shows Date Range');
  assert.equal(host.querySelector('[aria-label="Customer status filter"]'), null, 'All Statuses filter is removed');
  assert.deepEqual(
   [...host.querySelectorAll('thead th')].map((th) => th.textContent.trim()),
   ['CUSTOMER', 'ASSIGNED STAFF', 'BILLED AMOUNT', 'TARGET LEFT', 'CURRENT RANGE', 'ACTIONS'],
   'Customer Range table matches requested column order'
  );
  const rowActionButtons=host.querySelectorAll('tbody td.erp-table-actions button');
  assert.equal(rowActionButtons.length, 1, 'ACTIONS column keeps only the Print icon button');
  assert.equal(rowActionButtons[0].getAttribute('aria-label'), 'Print customer range report for Dashboard customer');
  assert.ok(host.querySelector('[aria-label="Print Customer Range Report (A4)"]'), 'Includes Print icon');
  const before=loads;await act(async()=>host.querySelector('[title="Refresh customer ranges"]').click());assert.ok(loads>before);assert.equal(syncs,0);
  await act(async()=>root.render(React.createElement(Hub,{canEdit:true,salesmen:[{id:1,name:'Staff'}]})));await act(async()=>host.querySelector('[title="Synchronize & Recalculate Month"]').click());assert.equal(syncs,1);
  assert.equal(host.querySelector('[aria-label="Change assigned staff"]'), null, 'Inline edit icon is removed from Assigned Staff column');
  assert.equal(host.querySelector('.range-calculation-link'), null, 'Billed amount cell uses GRN table typography instead of underlined link styling');
  assert.equal(host.querySelector('tbody .erp-table-code'), null, 'Customer code matches Customer List stacked subtitle style');
  const searchInput=host.querySelector('[aria-label="Search customer ranges"]');
  await act(async()=>{
   Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(searchInput,'NO_MATCH');
   searchInput.dispatchEvent(new window.Event('input',{bubbles:true}));
  });
  assert.match(host.querySelector('.sales-table-empty').textContent, /No Customer Ranges Match Your Filters/);
  await act(async()=>host.querySelector('[title="Reset all filters to default"]').click());
  assert.ok(host.querySelector('tbody').textContent.includes('Dashboard customer'));
 } finally {await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','localStorage','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
