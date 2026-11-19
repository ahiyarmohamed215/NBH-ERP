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
