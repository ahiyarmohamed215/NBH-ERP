import test from 'node:test';import assert from 'node:assert/strict';
import {invoiceReconciliationSummary as summary,reconciliationPayload} from '../src/utils/deliveryReconciliation.js';
const row={invoice:{id:1,recordVersion:4,subtotal:100,discountAmount:0,cashDiscountAmount:5,taxRate:0,netTotal:95,balanceAmount:95,returnedAmount:0,items:[{id:11,quantity:10,unitPrice:10,totalPrice:100}]},returnable:{11:8},hasNonCashPayment:false};
const pickLegacy=(s)=>({returned:s.returned,collected:s.collected,due:s.due,advance:s.advance,advanceUsed:s.advanceUsed,outstanding:s.outstanding,discountRemoved:s.discountRemoved,invalid:s.invalid});
test('partial cash keeps discount and returns are deducted before payment',()=>{
 const entry={returns:{11:{quantity:'2'}},payments:[{method:'CASH',amount:'30'}],returnReason:'Returned'};
 assert.deepEqual(pickLegacy(summary(row,entry)),{returned:19,collected:30,due:76,advance:0,advanceUsed:0,outstanding:46,discountRemoved:0,invalid:false});
 const payload=reconciliationPayload([row],{1:entry});assert.equal(payload[0].expectedVersion,4);assert.deepEqual(payload[0].returns,[{invoiceItemId:11,quantity:2,condition:'RESTOCKABLE'}]);
});
test('non-cash collection removes cash discount and requires a reference',()=>{
 const entry={returns:{11:{quantity:'2'}},payments:[{method:'CHEQUE',amount:'40',reference:'CH-01'}],returnReason:'Returned'};
 assert.deepEqual(pickLegacy(summary(row,entry)),{returned:20,collected:40,due:80,advance:0,advanceUsed:0,outstanding:40,discountRemoved:5,invalid:false});
 assert.ok(summary(row,{...entry,payments:[{method:'CHEQUE',amount:'40'}]}).invalid);
});
test('invalid return input is blocked while excess collections become advances',()=>{
 assert.ok(summary(row,{returns:{11:{quantity:'9'}},payments:[],returnReason:'Returned'}).invalid);
 const excess=summary(row,{payments:[{method:'CASH',amount:'120'}]});assert.equal(excess.invalid,false);assert.equal(excess.advance,25);assert.equal(excess.outstanding,0);
 assert.ok(summary(row,{returns:{11:{quantity:'1'}},payments:[]}).invalid);
 assert.equal(summary(row,{returns:{},payments:[]}).outstanding,95);
 assert.equal(summary({...row,hasNonCashPayment:true},{returns:{},payments:[]}).discountRemoved,5);
});

test('customer advances are used only once across trip invoices',async()=>{
 const {tripReconciliationSummaries}=await import('../src/utils/deliveryReconciliation.js');
 const rows=[{...row,invoice:{...row.invoice,id:1,customerId:8,customerAdvanceBalance:30}},{...row,invoice:{...row.invoice,id:2,customerId:8,customerAdvanceBalance:30}}];
 const totals=tripReconciliationSummaries(rows,{1:{payments:[]},2:{payments:[]}});
 assert.equal(totals[1].advanceUsed,30);assert.equal(totals[1].outstanding,65);assert.equal(totals[2].advanceUsed,0);assert.equal(totals[2].outstanding,95);
 const extra=tripReconciliationSummaries(rows,{1:{payments:[{method:'CASH',amount:'120'}]},2:{payments:[]}});
 assert.equal(extra[1].advance,25);assert.equal(extra[2].advanceUsed,55);assert.equal(extra[2].outstanding,40);
});

test('returns exceeding remaining invoice debt retain credit alongside new payments',()=>{
 const partiallyPaid={...row,invoice:{...row.invoice,paidAmount:85,balanceAmount:10}};
 const result=summary(partiallyPaid,{returns:{11:{quantity:'2'}},returnReason:'Returned',payments:[{method:'CASH',amount:'5'}]});
 assert.equal(result.returned,19);assert.equal(result.outstanding,0);assert.equal(result.advance,14);
});
test('pending return credit does not inflate advance balance and only extra cash payments become advance',()=>{
 const overReturned={...row,invoice:{...row.invoice,cashDiscountAmount:0,netTotal:5000,paidAmount:6000,balanceAmount:0,pendingReturnCredit:1000}};
 const withoutPayment=summary(overReturned,{payments:[]});
 assert.equal(withoutPayment.due,0);assert.equal(withoutPayment.advance,0);assert.equal(withoutPayment.outstanding,0);
 const withExtraCash=summary(overReturned,{payments:[{method:'CASH',amount:'500'}]});
 assert.equal(withExtraCash.collected,500);assert.equal(withExtraCash.advance,500);assert.equal(withExtraCash.outstanding,0);
});
