import test from 'node:test';
import assert from 'node:assert/strict';
import {allocateReturn,combineReturnDocuments} from '../src/utils/salesReturnPlan.js';
const line=(id,quantity,net)=>({invoiceId:id,invoiceItemId:id,invoiceNumber:`INV-${id}`,invoiceDate:'2026-10-30',availableQuantity:quantity,unitPrice:100,posDiscountRate:10,posDiscountAmount:2,invoiceDiscountRate:5,cashDiscountRate:4.75,netUnitAmount:net});
test('newest invoice is exhausted before older invoice and recorded discounts are allocated',()=>{
 const plan=allocateReturn([line(1,5,79.42),line(2,3,79.42)],5);
 assert.deepEqual(plan.lines.map(row=>[row.invoiceId,row.returnQuantity]),[[2,3],[1,2]]);
 assert.equal(plan.uncovered,0);assert.equal(plan.total,397.1);
 assert.equal(plan.lines[0].posDiscount,36);assert.equal(plan.lines[0].invoiceDiscount,13.2);assert.equal(plan.lines[0].cashDiscount,12.54);
});
test('uncovered quantities cannot silently become invoice-free returns',()=>{
 assert.equal(allocateReturn([],5).uncovered,5);
 assert.equal(allocateReturn([line(1,3,20)],5).uncovered,2);
});
test('combined popup retains both invoices, discounts, and outstanding credit',()=>{
 const detail=combineReturnDocuments([{returnNumber:'SR-1',invoiceNumber:'INV-2',totalAmount:60,availableCredit:20,items:[{quantity:3,cashDiscount:3}]},{returnNumber:'SR-2',invoiceNumber:'INV-1',totalAmount:40,availableCredit:40,items:[{quantity:2,cashDiscount:2}]}]);
 assert.equal(detail.totalAmount,100);assert.equal(detail.availableCredit,60);
 assert.deepEqual(detail.items.map(row=>[row.invoiceNumber,row.quantity,row.cashDiscount]),[['INV-2',3,3],['INV-1',2,2]]);
});
test('batch status reflects partial usage across invoices and legacy completed returns are approved',()=>{
 assert.equal(combineReturnDocuments([{status:'COMPLETED'}]).status,'APPROVED');
 const partial=combineReturnDocuments([{status:'APPLIED_TO_INVOICE',appliedCredit:60,availableCredit:0},{status:'APPROVED',appliedCredit:0,availableCredit:40}]);
 assert.equal(partial.status,'PARTIALLY_APPLIED_TO_INVOICE');assert.equal(partial.appliedCredit,60);assert.equal(partial.availableCredit,40);
 assert.equal(combineReturnDocuments([{status:'APPLIED_TO_INVOICE'},{status:'APPLIED_TO_INVOICE'}]).status,'APPLIED_TO_INVOICE');
});
test('combined popup handles good return, damaged, rejected, deducted from invoice and cancelled statuses', () => {
 assert.equal(combineReturnDocuments([{status:'GOOD_RETURN'}]).status,'GOOD_RETURN');
 assert.equal(combineReturnDocuments([{status:'DAMAGED'}]).status,'DAMAGED');
 assert.equal(combineReturnDocuments([{status:'REJECTED'}]).status,'REJECTED');
 assert.equal(combineReturnDocuments([{status:'CANCELLED'}]).status,'CANCELLED');
 const deducted = combineReturnDocuments([{status:'DEDUCTED_FROM_INVOICE'},{status:'GOOD_RETURN'}]);
 assert.equal(deducted.status,'PARTIALLY_APPLIED_TO_INVOICE');
});
