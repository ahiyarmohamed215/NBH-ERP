import test from 'node:test';
import assert from 'node:assert/strict';
import {invoiceAccountSummary as summary} from '../src/utils/invoiceAccountSummary.js';
import {invoicePrintHtml} from '../src/utils/invoicePrint.js';
test('current invoice is excluded from previous delivered debt and advances are subtracted once',()=>{
 const invoice={status:'PARTIAL',deliveryStatus:'DELIVERED',netTotal:100,paidAmount:20,balanceAmount:80,customerOutstandingBalance:130,customerAdvanceBalance:30,advanceAppliedAmount:10};
 const result=summary(invoice);assert.equal(result.previousOutstanding,50);assert.equal(result.totalToPay,100);assert.equal(result.advanceApplied,10);
 assert.equal(summary({...invoice,deliveryStatus:'OUT_FOR_DELIVERY'}).totalToPay,180);
 assert.equal(summary({...invoice,customerAdvanceBalance:999}).totalToPay,0);
 assert.equal(summary({...invoice,previousOutstandingBalance:0}).totalToPay,50);
});
test('invoice print shows a single net account balance in header and totals',()=>{
 const html=invoicePrintHtml({invoiceNumber:'INV-ACCOUNT',netTotal:100,balanceAmount:80,paidAmount:20,previousOutstandingBalance:50,customerAdvanceBalance:30,items:[]});
 assert.match(html,/Total Amount to Pay: <strong>LKR 100.00/);
 assert.doesNotMatch(html,/Advance Available|Total Delivered Outstanding/);
 assert.match(html,/Previous Outstanding: <strong>LKR 20.00/);
 const advance=invoicePrintHtml({netTotal:100,balanceAmount:0,paidAmount:100,previousOutstandingBalance:0,customerAdvanceBalance:50,items:[]});
 assert.match(advance,/Advance Available: <strong>LKR 50.00/);
 assert.doesNotMatch(advance,/Outstanding Balance/);
});
test('invoice balance follows first invoice, partial payment, carry forward and excess advance',()=>{
 assert.equal(summary({netTotal:100,balanceAmount:100}).balanceAmount,100);
 assert.equal(summary({netTotal:100,paidAmount:50,balanceAmount:50}).balanceAmount,50);
 assert.equal(summary({netTotal:100,balanceAmount:100,previousOutstandingBalance:50}).balanceAmount,150);
 const overpaid=summary({netTotal:100,paidAmount:100,balanceAmount:0,customerAdvanceBalance:50});
 assert.equal(overpaid.balanceLabel,'Advance Available');assert.equal(overpaid.balanceAmount,50);
 const next=summary({netTotal:100,balanceAmount:100,customerAdvanceBalance:50});
 assert.equal(next.balanceLabel,'Outstanding Balance');assert.equal(next.balanceAmount,50);
 const applied=summary({netTotal:100,paidAmount:50,balanceAmount:50,advanceAppliedAmount:50,customerAdvanceBalance:0});
 assert.equal(applied.balanceAmount,50,'Already allocated advance is not deducted twice');
});

test('account totals only affect the payable on the invoice with the carried balance',()=>{
 const invoice={netTotal:100,balanceAmount:100,customerOutstandingBalance:50,customerAdvanceBalance:30};
 const next={...invoice,previousOutstandingBalance:50,previousAdvanceBalance:30};
 const later={...invoice,previousOutstandingBalance:0,previousAdvanceBalance:0};
 assert.equal(summary(next).totalToPay,120);
 assert.equal(summary(later).totalToPay,100);
 assert.equal(summary({...later,deliveryStatus:'DELIVERED'}).carryAdvance,0);
 assert.match(invoicePrintHtml(next),/Previous Outstanding: <strong>LKR 20.00/);
 assert.doesNotMatch(invoicePrintHtml(later),/Previous Outstanding|Advance Brought Forward|Advance Available/);
});

test('invoice popup hides zero balances and payment allocation wording',async()=>{
 const {createServer}=await import('vite');const React=await import('react');const {renderToStaticMarkup}=await import('react-dom/server');
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const {default:Header}=await server.ssrLoadModule('/src/components/InvoiceDetailsSummary.jsx');
  const {default:Totals}=await server.ssrLoadModule('/src/components/InvoiceTotals.jsx');
  const render=invoice=>renderToStaticMarkup(React.createElement(React.Fragment,null,React.createElement(Header,{invoice}),React.createElement(Totals,{invoice})));
  const clear=render({netTotal:100,paidAmount:100,balanceAmount:0});
  assert.doesNotMatch(clear,/Previous Outstanding|Advance Available|Advance Brought Forward|Outstanding Balance|Paid [Tt]oward/);
  assert.doesNotMatch(clear,/>Invoice Total</);
  const fresh=render({netTotal:100,balanceAmount:100});assert.doesNotMatch(fresh,/>Invoice Total</);
  const due=render({netTotal:100,balanceAmount:100,previousOutstandingBalance:50});
  assert.equal((due.match(/>Invoice Total</g) || []).length,2);
  assert.match(due,/Previous Outstanding/);assert.match(due,/150.00/);assert.doesNotMatch(due,/Paid [Tt]oward/);
  const advance=render({netTotal:100,balanceAmount:0,customerAdvanceBalance:50});
  assert.equal((advance.match(/>Invoice Total</g) || []).length,2);
  assert.match(advance,/Advance Available/);assert.doesNotMatch(advance,/Previous Outstanding|Outstanding Balance/);
 }finally{await server.close();}
});

test('printed payment details follow the popup visibility rules',()=>{
 const fresh=invoicePrintHtml({netTotal:100,balanceAmount:100,items:[]});
 assert.doesNotMatch(fresh,/Previous Outstanding|Advance Brought Forward|Advance Applied|Paid Toward|Invoice Total:|<span>Invoice Total<\/span>/);
 assert.match(fresh,/Total Amount to Pay: <strong>LKR 100.00/);
 const clear=invoicePrintHtml({netTotal:100,paidAmount:100,balanceAmount:0,items:[]});
 assert.doesNotMatch(clear,/Previous Outstanding|Advance Available|Advance Brought Forward|Outstanding Balance|Total Amount to Pay:|Advance Included in Paid/);
 const broughtForward=invoicePrintHtml({netTotal:100,balanceAmount:100,previousOutstandingBalance:50,items:[]});
 assert.match(broughtForward,/Invoice Total: <strong>LKR 100.00/);assert.match(broughtForward,/Previous Outstanding: <strong>LKR 50.00/);assert.match(broughtForward,/Total Amount to Pay: <strong>LKR 150.00/);
});

test('printed payment label matches popup and blank methods leave no placeholder',()=>{
 const cash=invoicePrintHtml({netTotal:100,balanceAmount:100,paymentMethod:'CASH',items:[]});
 assert.match(cash,/<div class="payment-method"><strong>Cash Payment<\/strong>/);assert.doesNotMatch(cash,/Method:/);
 const blank=invoicePrintHtml({netTotal:100,balanceAmount:100,cashDiscountAmount:5,items:[]});
 assert.match(blank,/meta-card meta-payment no-payment-method/);assert.doesNotMatch(blank,/<div class="payment-method">|Method:/);
});

test('direct returns reduce invoice totals and allocated credits are counted only once',()=>{
 const direct=summary({netTotal:100,returnedAmount:30,paidAmount:20});
 assert.equal(direct.netTotal,70);assert.equal(direct.invoiceDue,50);
 const allocated=summary({netTotal:100,returnedAmount:30,deferredReturnCreditAmount:10,paidAmount:35,appliedSalesReturns:[{amount:15}]});
 assert.equal(allocated.netTotal,65);assert.equal(allocated.invoiceDue,45);
});

test('printed direct returns show the deduction and remaining invoice debt',()=>{
 const html=invoicePrintHtml({netTotal:100,returnedAmount:30,paidAmount:20,balanceAmount:50,items:[]});
 assert.match(html,/Sales Return Deduction<\/span><strong>LKR 30.00/);
 assert.match(html,/Total Amount to Pay: <strong>LKR 50.00/);
 assert.doesNotMatch(html,/No sales returns applied to this invoice/);
});
test('delivered invoice shortfall adds to payable, overpayment reduces as advance, and unapplied return credit does not',()=>{
 const underpaid=summary({netTotal:3000,balanceAmount:3000,previousOutstandingBalance:500,customerAdvanceBalance:0});
 assert.equal(underpaid.previousOutstanding,500);
 assert.equal(underpaid.totalToPay,3500);
 const overpaid=summary({netTotal:3000,balanceAmount:3000,previousOutstandingBalance:0,customerAdvanceBalance:1000});
 assert.equal(overpaid.carryAdvance,1000);
 assert.equal(overpaid.totalToPay,2000);
 const unappliedReturn=summary({netTotal:319.20,returnedAmount:159.60,deferredReturnCreditAmount:159.60,paidAmount:0,balanceAmount:319.20,customerAdvanceBalance:0});
 assert.equal(unappliedReturn.netTotal,319.20);
 assert.equal(unappliedReturn.totalToPay,319.20);
 assert.equal(unappliedReturn.carryAdvance,0);
 assert.equal(unappliedReturn.pendingReturnCredit,0);
 const pendingOverReturn=summary({netTotal:5000,paidAmount:6000,balanceAmount:0,appliedSalesReturns:[{amount:6000}],deliveryStatus:'PENDING',status:'PAID',customerAdvanceBalance:0,pendingReturnCredit:1000});
 assert.equal(pendingOverReturn.netTotal,0);
 assert.equal(pendingOverReturn.advance,0);
 assert.equal(pendingOverReturn.pendingReturnCredit,1000);
 const printOverReturn=invoicePrintHtml({netTotal:5000,paidAmount:6000,balanceAmount:0,appliedSalesReturns:[{returnNumber:'RTN-1',creditNoteNumber:'CRN-1',amount:6000,totalAmount:6000}],deliveryStatus:'PENDING',status:'PAID',customerAdvanceBalance:0,pendingReturnCredit:1000,items:[]});
 assert.match(printOverReturn,/Pending Return Credit: <strong>LKR 1,000.00/);
 assert.match(printOverReturn,/Pending Return Credit \(On Delivery\)<\/span><strong>LKR 1,000.00/);
});
test('invoice popup and print show carried invoice numbers and dates below outstanding and advance balances',async()=>{
 const carriedInvoice={
  invoiceNumber:'INV-NEW',netTotal:1000,balanceAmount:1000,
  previousOutstandingBalance:200,previousAdvanceBalance:50,
  carriedOutstandings:[{id:1,documentNumber:'INV-OLD-1',documentDate:'2026-11-28',amount:200,currentRemaining:200}],
  carriedAdvances:[{id:2,documentNumber:'ADV-001',documentDate:'2026-11-29',sourceInvoiceNumber:'INV-OVER-0',sourceInvoiceDate:'2026-11-25',amount:50,currentRemaining:50}],
  items:[]
 };
 const html=invoicePrintHtml(carriedInvoice);
 assert.match(html,/INV-OLD-1 \(2026-11-28\)/);
 assert.match(html,/Overpayment on INV-OVER-0 \(2026-11-25\).*ADV-001/);
 const {createServer}=await import('vite');const React=await import('react');const {renderToStaticMarkup}=await import('react-dom/server');
 const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
 try{
  const {default:Header}=await server.ssrLoadModule('/src/components/InvoiceDetailsSummary.jsx');
  const {default:Totals}=await server.ssrLoadModule('/src/components/InvoiceTotals.jsx');
  const {default:StatusBadge}=await server.ssrLoadModule('/src/components/StatusBadge.jsx');
  const headerOnlyHtml=renderToStaticMarkup(React.createElement(Header,{invoice:carriedInvoice}));
  assert.doesNotMatch(headerOnlyHtml,/INV-OLD-1|INV-OVER-0|ADV-001/);
  assert.match(headerOnlyHtml,/Previous Outstanding/);
  const totalsOnlyHtml=renderToStaticMarkup(React.createElement(Totals,{invoice:carriedInvoice}));
  assert.match(totalsOnlyHtml,/INV-OLD-1 \(2026-11-28\)/);
  assert.match(totalsOnlyHtml,/Overpayment on INV-OVER-0 \(2026-11-25\).*ADV-001/);
  const badgeHtml=renderToStaticMarkup(React.createElement(StatusBadge,{status:'ADDED_TO_INVOICE'}));
  assert.match(badgeHtml,/Added to Invoice/);
  const {default:InvoiceViewModal}=await server.ssrLoadModule('/src/components/InvoiceViewModal.jsx');
  const paidPopupHtml=renderToStaticMarkup(React.createElement(InvoiceViewModal,{
   invoice:{
    id:1,invoiceNumber:'INV-001',status:'PAID',deliveryStatus:'DELIVERED',
    netTotal:500,paidAmount:500,balanceAmount:0,
    invoicePayments:[{id:10,paymentNumber:'REC-1',paymentDate:'2026-12-01',paymentMethod:'CASH',amount:500}],
    settledOutstandingPayments:[{id:11,invoiceNumber:'INV-000',paymentNumber:'REC-2',paymentDate:'2026-12-01',paymentMethod:'CASH',amount:200}],
    items:[]
   },
   onClose:()=>{}
  }));
  assert.doesNotMatch(paidPopupHtml,/PAYMENTS APPLIED|PREVIOUS OUTSTANDING SETTLED/);
  assert.match(paidPopupHtml,/LKR 500\.00/);
  const inTransitHtml=renderToStaticMarkup(React.createElement(Header,{
   invoice:{invoiceNumber:'INV-002',status:'COMPLETED',deliveryStatus:'OUT_FOR_DELIVERY',netTotal:1000,balanceAmount:1000,previousOutstandingBalance:200}
  }));
  assert.match(inTransitHtml,/LKR 1,200\.00/);
 }finally{await server.close();}
});
