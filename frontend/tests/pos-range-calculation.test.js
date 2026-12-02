import test from 'node:test';import assert from 'node:assert/strict';import React,{act} from 'react';import {createServer} from 'vite';import {Window} from 'happy-dom';
test('POS ranges explain reviewed bills, invoice discounts, dated returns and goal shortfall per customer',async()=>{
 const window=new Window();Object.assign(globalThis,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true});const {createRoot}=await import('react-dom/client');const host=document.createElement('div');document.body.append(host);const root=createRoot(host);const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try {
 const {default:Progress}=await server.ssrLoadModule('/src/components/PosRangeProgress.jsx');
 const {default:InvoiceSummary}=await server.ssrLoadModule('/src/components/InvoiceDetailsSummary.jsx');
 const calculation={reviewedBillTotal:200,invoiceOverallDiscount:10,invoiceCashDiscount:4.5,provisionalCashDiscount:5,taxAdjustment:0,amountBeforeReturns:180.5,salesReturns:20,monthlyPurchases:160.5,reviewedBills:[{id:1,number:'HLD-REVIEW',date:'2026-11-02',stage:'WAREHOUSE_REVIEWED',amount:100,cashDiscount:5,qualifyingAmount:95},{id:2,number:'HLD-INVOICED',date:'2026-11-03',stage:'INVOICED',invoiceNumber:'INV-EXPLAIN',amount:100,overallDiscount:10,cashDiscount:4.5,qualifyingAmount:85.5}],salesReturnDocuments:[{id:1,number:'SR-NOV',date:'2026-11-04',invoiceNumber:'INV-EXPLAIN',amount:20}]};
 const progress={periodStart:'2026-11-01',periodEnd:'2026-11-30',monthlyPurchases:160.5,currentRangeName:'Range 1',calculation,ranges:[{name:'Range 2',goal:200,completedAmount:160.5}],targets:[{name:'November offer',startDate:'2026-11-01',endDate:'2026-11-30',calculation:{...calculation,reviewedBills:[],salesReturnDocuments:[],monthlyPurchases:90},milestones:[{name:'Offer goal',goal:100,completedAmount:90}]}]};
 await act(async()=>root.render(React.createElement(Progress,{customer:{id:1,name:'Explain Customer'},progress,onClose:()=>{}})));
 assert.match(document.body.textContent,/Explain Customer/);assert.match(document.querySelector('[aria-label="Warehouse review bills"]').textContent,/HLD-REVIEW/);
 assert.match(document.querySelector('[aria-label="Created invoices"]').textContent,/INV-EXPLAIN.*LKR 100\.00.*LKR 10\.00.*LKR 4\.50.*LKR 85\.50/s);
 assert.doesNotMatch(document.querySelector('[aria-label="Created invoices"]').textContent,/HLD-INVOICED|source bills/);
 assert.equal(document.querySelector('[aria-label="Created invoices"] thead th:first-child').textContent,'Invoice');
 assert.match(document.querySelector('[aria-label="Returns deducted from progress"]').textContent,/SR-NOV.*2026-11-04/);
 const totalsText=document.querySelector('[aria-label="Calculation totals"]').textContent;
 assert.equal(totalsText,'Warehouse review billsLKR 95.00Created invoicesLKR 85.50Subtotal before returnsLKR 180.50Less: Sales returns− LKR 20.00Qualifying amountLKR 160.50');
 assert.equal(document.querySelector('[aria-label="Warehouse review summary"]'),null,'Removes duplicate review header metrics');
 assert.equal(document.querySelector('[aria-label="Created invoices summary"]'),null,'Removes duplicate invoice header metrics');
 assert.match(document.querySelector('[aria-label="Warehouse review bills"] tfoot').textContent,/TotalLKR 100\.00LKR 5\.00LKR 95\.00/);
 assert.match(document.querySelector('[aria-label="Created invoices"] tfoot').textContent,/TotalLKR 100\.00LKR 10\.00LKR 4\.50LKR 85\.50/);
 assert.match(document.querySelector('[aria-label="Current achievement"]').textContent,/Range 1 achieved.*160.50.*39.50 to go/);assert.ok(document.querySelector('[aria-label="Current achievement"] .lucide-trophy'));
 const search=document.querySelector('[aria-label="Find range documents"]');
 await act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(search,'INV-EXPLAIN');search.dispatchEvent(new window.Event('input',{bubbles:true}));});
 assert.doesNotMatch(document.querySelector('[aria-label="Warehouse review bills"]').textContent,/HLD-REVIEW/);
 assert.match(document.querySelector('[aria-label="Created invoices"]').textContent,/INV-EXPLAIN/);
 assert.match(document.querySelector('[aria-label="Calculation totals"]').textContent,/Qualifying amount.*LKR 160\.50/);
 assert.doesNotMatch(document.body.textContent,/How the amount is counted|Tax adjustment/);
 assert.equal(document.querySelector('[aria-label="Created invoices"] thead tr').children.length,6);
 await act(async()=>document.querySelector('[aria-label="Clear search text"]').click());
 assert.match(document.querySelector('[aria-label="Warehouse review bills"]').textContent,/HLD-REVIEW/);
 await act(async()=>document.querySelector('[aria-label="Progress calculation"]').click());await act(async()=>[...document.querySelectorAll('[role="option"]')].find(node=>node.textContent.includes('November offer')).click());assert.match(document.body.textContent,/Offer goal/);assert.doesNotMatch(document.body.textContent,/HLD-REVIEW|SR-NOV/);assert.match(document.body.textContent,/No sales returns in this period/);
 await act(async()=>root.render(React.createElement(InvoiceSummary,{invoice:{netTotal:100,paidAmount:20,balanceAmount:80,previousOutstandingBalance:50,customerAdvanceBalance:30}})));
 const payment=document.querySelector('[aria-label="Payment Details"]');assert.match(payment.textContent,/Total amount to payLKR 100.00/);assert.match(payment.textContent,/Previous outstandingLKR 50.00/);assert.match(payment.textContent,/Advance availableLKR 30.00/);
 } finally {await act(async()=>root.unmount());await server.close();await window.happyDOM.close();for(const key of ['window','document','IS_REACT_ACT_ENVIRONMENT'])delete globalThis[key];}
});
