import test from 'node:test';
import assert from 'node:assert/strict';
import {heldInvoiceCreationOptions} from '../src/utils/heldInvoiceCreation.js';
test('direct creation preserves page discounts and applies only selected return credits within the total',()=>{
 const preview={cashDiscountBase:100,totalAmount:100,taxRate:0,returnCredits:[{id:10,available:60},{id:11,available:50}]};
 const options={discountPercent:10,cashDiscountPercent:5};
 assert.deepEqual(heldInvoiceCreationOptions(preview,options),{discountPercent:10,discountAmount:10,cashDiscountPercent:5,cashDiscount:true,returnCredits:{}});
 assert.deepEqual(heldInvoiceCreationOptions(preview,{...options,selectedReturnCreditIds:['10','11']}).returnCredits,{10:60,11:25.5});
 assert.deepEqual(heldInvoiceCreationOptions(preview,{...options,selectedReturnCreditIds:['11']}).returnCredits,{11:50});
 assert.deepEqual(heldInvoiceCreationOptions(preview,{selectedReturnCreditIds:['missing']}).returnCredits,{});
});
