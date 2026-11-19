import test from 'node:test';
import assert from 'node:assert/strict';
import {salesReturnCalculation,salesReturnCalculationText,salesReturnDiscountAmount} from '../src/utils/salesReturnCalculation.js';

test('return calculation explains the original invoice discounts and reconciles to its recorded amount',()=>{
 const item={quantity:3,originalUnitPrice:100,grossAmount:300,posPercentageDiscount:30,posAmountDiscount:6,invoiceDiscount:10,cashDiscount:5,taxAmount:0,totalAmount:249,conditionType:'RESTOCKABLE'};
 const result=salesReturnCalculation({status:'GOOD_RETURN'},item);
 assert.equal(result.kind,'invoice');assert.equal(result.gross,300);assert.deepEqual(result.steps.map(step=>step.amount),[-30,-6,-10,-5]);
 assert.equal(result.gross+result.steps.reduce((sum,step)=>sum+step.amount,0),result.total);
 assert.match(salesReturnCalculationText({status:'GOOD_RETURN'},item),/100.00.*3.*300.00.*POS percentage discount.*Cash discount.*249.00/);
});
test('fractional quantities, tax, and a recorded adjustment reconcile to the actual return amount',()=>{
 const result=salesReturnCalculation({status:'DAMAGED'},{quantity:0.333,originalUnitPrice:99.99,grossAmount:33.30,posPercentageDiscount:3.33,cashDiscount:1,taxAmount:0.51,totalAmount:29.49});
 assert.equal(result.steps.at(-1).label,'Rounding / adjustment');assert.equal(result.steps.at(-1).amount,0.01);
 assert.equal(Math.round((result.gross+result.steps.reduce((sum,step)=>sum+step.amount,0))*100),2949);
});
test('draft estimates and legacy net prices do not invent original invoice discounts',()=>{
 const item={quantity:3,unitPrice:1000,totalAmount:3000};
 const estimate=salesReturnCalculation({status:'DRAFT'},item);assert.equal(estimate.kind,'estimate');assert.equal(estimate.unitPrice,1000);assert.deepEqual(estimate.steps,[]);
 assert.match(estimate.message,/Saved estimate/);
 assert.equal(salesReturnCalculation({status:'GOOD_RETURN'},item).kind,'net');
 assert.equal(salesReturnCalculation({status:'DRAFT'},{quantity:3,totalAmount:3000}).unitPrice,1000);
});
test('rejected goods have no credit calculation',()=>{
 const result=salesReturnCalculation({status:'REJECTED'},{quantity:2,conditionType:'REJECTED',totalAmount:0});assert.equal(result.kind,'rejected');assert.equal(result.total,0);assert.match(result.message,/do not create invoice credit/);
});

test('Discount column sums invoice and POS discounts without including tax or inventing draft discounts',()=>{
 assert.equal(salesReturnDiscountAmount({posPercentageDiscount:30,posAmountDiscount:6,invoiceDiscount:10,cashDiscount:5,taxAmount:15}),51);
 assert.equal(salesReturnDiscountAmount({posPercentageDiscount:0,posAmountDiscount:0,invoiceDiscount:0,cashDiscount:0}),0);
 assert.equal(salesReturnDiscountAmount({unitPrice:100,totalAmount:300}),null);
 assert.equal(salesReturnDiscountAmount({conditionType:'REJECTED',posAmountDiscount:10}),null);
});
