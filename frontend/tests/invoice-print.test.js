import test from 'node:test';
import assert from 'node:assert/strict';
import {invoiceDiscounts} from '../src/utils/invoiceDiscounts.js';
import {invoicePrintHtml} from '../src/utils/invoicePrint.js';
test('invoice print has warehouse sections, source dates, discounts, totals, and safe content',()=>{
 const invoice={invoiceNumber:'INV-9',customerName:'<script>alert(1)</script>',customerAddress:'12 Main Street',invoiceDate:'2026-11-01',createdAt:'2026-11-01T14:30:00',paymentStatus:'PENDING',deliveryStatus:'PENDING',packing:{boxes:7,bags:4,pBags:1,others:0},overallDiscountAmount:10,cashDiscountAmount:4.5,netTotal:85.5,warehouseSections:[{warehouseId:1,warehouseName:'Warehouse 1',billNumber:'HLD-A',packing:{boxes:2,bags:1,pBags:0,others:0},billDate:'2026-10-29',total:60,items:[{productName:'Part A',productSku:'A',quantity:2,unitPrice:40,discountRate:25,totalPrice:60}]},{warehouseId:2,warehouseName:'Warehouse 2',billNumber:'HLD-B',billDate:'2026-10-30',total:40,items:[{productName:'Part B',quantity:1,unitPrice:40,totalPrice:40}]}]};
 const html=invoicePrintHtml(invoice);
 for(const value of ['Warehouse 1','Warehouse 2','HLD-A','HLD-B','2026-10-29','2026-10-30','Subtotal','Discount','Packing Count:','Box <b>2</b>','80.00','20.00','85.50','Overall Packing Count','Prepared / Authorized By','Customer Acceptance','02:30 PM'])assert.ok(html.includes(value),value);
 assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>'));assert.ok(!html.includes('Balance Due'));assert.ok(!html.includes('Amount Settled'));assert.ok(!html.includes('Payment:'));assert.ok(html.includes('12 Main Street'));
 const zero=invoicePrintHtml({...invoice,overallDiscountAmount:0,cashDiscountAmount:0});assert.match(zero,/Overall Invoice Discount \(0%\)<\/span><strong>LKR 0.00/);assert.match(zero,/Cash Discount \(0%\)<\/span><strong>LKR 0.00/);
 assert.match(zero,/No sales returns applied to this invoice/);assert.match(zero,/Sales Return Deduction<\/span><strong>LKR 0.00/);
 const returned=invoicePrintHtml({...invoice,appliedSalesReturns:[{returnNumber:'SR-1<script>',creditNoteNumber:'CN-1',amount:20},{returnNumber:'SR-2',creditNoteNumber:'CN-2',amount:5}]});
 assert.match(returned,/SR-1&lt;script&gt;/);assert.match(returned,/CN-2/);assert.match(returned,/Sales Return Deduction<\/span><strong>LKR 25.00/);assert.match(returned,/Net Invoice Total<\/span><strong>LKR 60.50/);assert.ok(!returned.includes('No sales returns applied'));assert.ok(returned.indexOf('<section class="sales-returns">')<returned.indexOf('<div class="bottom">'));
});

test('return item discounts reconcile and only allocated credit reduces invoice',()=>{
 const html=invoicePrintHtml({netTotal:200,items:[],appliedSalesReturns:[{returnNumber:'SR-1',creditNoteNumber:'CN-1',amount:40,totalAmount:85,items:[{productName:'Returned <item>',productSku:'SKU-1',quantity:2,unitPrice:50,grossAmount:100,posPercentageDiscount:10,posAmountDiscount:2,invoiceDiscount:3,cashDiscount:1,taxAmount:1,totalAmount:85}]}]});
 assert.match(html,/Returned &lt;item&gt;/);assert.match(html,/Return Line Total/);assert.match(html,/<td>16.00<\/td><td>1.00<\/td><td>85.00<\/td>/);
 assert.match(html,/Return Total<\/span><strong>LKR 85.00/);assert.match(html,/Applied to This Invoice<\/span><strong>LKR 40.00/);assert.match(html,/Net Invoice Total<\/span><strong>LKR 160.00/);
});

test('discount rates use pretax source value and cash rate follows invoice discount',()=>{
 const invoice={subtotal:283475,discountAmount:28347.5,overallDiscountAmount:28347.5,cashDiscountAmount:12756.38,netTotal:242371.12,items:[]};
 const d=invoiceDiscounts(invoice);assert.equal(d.overall.percentage,'10%');assert.equal(d.cash.percentage,'5%');assert.equal(d.cash.base,255127.5);
 const taxed=invoiceDiscounts({...invoice,warehouseSections:[{subtotal:300000,billDiscount:16525,taxAmount:56695,total:340170}]});assert.equal(taxed.overall.percentage,'10%');assert.equal(taxed.cash.percentage,'5%');
 const html=invoicePrintHtml(invoice);assert.match(html,/discount-overall/);assert.match(html,/Overall Invoice Discount \(10%\)<\/span>/);assert.match(html,/Cash Discount \(5%\)<\/span>/);assert.ok(!html.includes("% of LKR"));
 assert.equal(invoiceDiscounts({subtotal:0,cashDiscountAmount:0}).cash.percentage,'0%');assert.equal(invoiceDiscounts({cashDiscountAmount:10}).cash.percentage,null);
});

test('invoice print shows accurate page numbers across multi-page and single-page sheets',()=>{
 const single=invoicePrintHtml({
  invoiceNumber:'INV-1',
  customerName:'Test Customer',
  invoiceDate:'2026-11-01',
  items:[{productName:'Item 1',quantity:1,unitPrice:100,totalPrice:100}],
  netTotal:100
 });
 assert.ok(single.includes('Page 1 of 1'));

 const multi=invoicePrintHtml({
  invoiceNumber:'INV-2',
  customerName:'Test Customer',
  invoiceDate:'2026-11-01',
  warehouseSections:[
   {warehouseId:1,warehouseName:'Warehouse 1',billNumber:'HLD-1',items:[
    {productName:'A1',quantity:1,unitPrice:50,totalPrice:50},
    {productName:'A2',quantity:1,unitPrice:50,totalPrice:50},
    {productName:'A3',quantity:1,unitPrice:50,totalPrice:50},
    {productName:'A4',quantity:1,unitPrice:50,totalPrice:50}
   ]},
   {warehouseId:2,warehouseName:'Warehouse 2',billNumber:'HLD-2',items:[
    {productName:'B1',quantity:1,unitPrice:50,totalPrice:50},
    {productName:'B2',quantity:1,unitPrice:50,totalPrice:50},
    {productName:'B3',quantity:1,unitPrice:50,totalPrice:50},
    {productName:'B4',quantity:1,unitPrice:50,totalPrice:50}
   ]}
  ],
  netTotal:100
 });
 assert.ok(multi.includes('Page 1 of 2'));
 assert.ok(multi.includes('Page 2 of 2'));
 const sheets = multi.split('<section>').slice(1);
 assert.ok(sheets[0].includes('class="document-header"'));
 assert.ok(!sheets[1].includes('class="document-header"'));
 assert.ok(sheets[1].includes('class="document-footer"'));
});

test('invoice print includes dedicated signature space, return policy, and order hotline',()=>{
 const html=invoicePrintHtml({
  invoiceNumber:'INV-10',
  customerName:'Acme Store',
  invoiceDate:'2026-11-01',
  items:[{productName:'Item 1',quantity:1,unitPrice:100,totalPrice:100}],
  netTotal:100
 });
 assert.ok(html.includes('sig-space'));
 assert.ok(html.includes('Thank you for your business!'));
 assert.ok(html.includes('Return Policy'));
 assert.ok(html.includes('More Orders'));
 assert.ok(html.includes('+94 77 123 4567'));
});

test('header omits route and source bills, and displays recorded payment method',()=>{
 const cashInv=invoicePrintHtml({
  invoiceNumber:'INV-11',
  customerName:'Acme Store',
  customerDeliveryRouteName:'North Route',
  sourceHeldNumbers:['HLD-99'],
  paymentMethod:'CASH',
  cashDiscountAmount:50,
  netTotal:500,
  items:[{productName:'Item 1',quantity:1,unitPrice:550,totalPrice:550}]
 });
 assert.ok(!cashInv.includes('Route:'));
 assert.ok(!cashInv.includes('Source Bills:'));
 assert.ok(cashInv.includes('Cash Payment'));;

 const creditInv=invoicePrintHtml({
  invoiceNumber:'INV-12',
  customerName:'Acme Store',
  paymentMethod:'CREDIT',
  netTotal:500,
  items:[{productName:'Item 1',quantity:1,unitPrice:500,totalPrice:500}]
 });
 assert.ok(!creditInv.includes('Method: <strong>CREDIT</strong>'));
 assert.ok(!creditInv.includes('Method: <strong>Credit</strong>'));
});

test('printed invoice status is Created or Cancelled independently of payment status',()=>{
 for(const status of ['COMPLETED','PARTIAL','PAID']){
  const html=invoicePrintHtml({invoiceNumber:'INV-STATUS',status,items:[],netTotal:100});
  assert.match(html,/<span class="status-badge status-badge-success"><span class="status-dot"><\/span>CREATED<\/span>/);
 }
 for(const status of ['VOIDED','CANCELLED']){
  const html=invoicePrintHtml({invoiceNumber:'INV-STATUS',status,items:[],netTotal:100});
  assert.match(html,/<span class="status-badge status-badge-cancelled"><span class="status-dot"><\/span>CANCELLED<\/span>/);assert.doesNotMatch(html,/>VOIDED<|>COMPLETED</);
 }
});
