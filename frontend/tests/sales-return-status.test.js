import test from 'node:test';
import assert from 'node:assert/strict';
import {getReturnLifecycleStatus,getReturnCondition,getReturnConditions,getSettlementStatus,conditionStatuses,canEditSalesReturn,returnStatusLabel} from '../src/utils/salesReturnStatus.js';

test('SR 8 exposes damaged deduction and rejected handback as separate condition/status pairs',()=>{
 const row={status:'DAMAGED',condition:'REJECTED',settlementStatus:'DEDUCTED_IN_INVOICE',originalInvoiceDeduction:3992.75,items:[{conditionType:'DAMAGED'},{conditionType:'DAMAGED'},{conditionType:'REJECTED'}]};
 assert.equal(getReturnCondition(row),'MIXED');assert.deepEqual(getReturnConditions(row),['DAMAGED','REJECTED']);
 assert.deepEqual(conditionStatuses(row),[{condition:'DAMAGED',status:'DEDUCTED_IN_INVOICE'},{condition:'REJECTED',status:'NOT_ADDED_TO_DELIVERY'}]);
 assert.equal(canEditSalesReturn(row),false);assert.match(returnStatusLabel(row),/Damaged: Deducted in Invoice.*Rejected: Not Added to Delivery/);
});
test('pure rejected returns never inherit an invoice deduction and cancelled deliveries release handback status',()=>{
 const row={status:'REJECTED',settlementStatus:'DEDUCTED_IN_INVOICE',items:[{conditionType:'REJECTED'}]};
 assert.equal(getSettlementStatus(row),'NOT_ADDED_TO_DELIVERY');
 assert.equal(getSettlementStatus({...row,rejectedDeliveryId:1,rejectedDeliveryStatus:'SCHEDULED'}),'ADDED_TO_DELIVERY');
 assert.equal(getSettlementStatus({...row,rejectedDeliveryId:1,rejectedDeliveryStatus:'DELIVERED'}),'RETURNED_TO_CUSTOMER');
 assert.equal(getSettlementStatus({...row,rejectedDeliveryId:1,rejectedDeliveryStatus:'CANCELLED'}),'NOT_ADDED_TO_DELIVERY');
});
test('partial credit uses Deducted in Invoice while retaining the remaining balance and edit lock',()=>{
 const row={status:'GOOD_RETURN',appliedCredit:40,availableCredit:60};
 assert.equal(getSettlementStatus(row),'DEDUCTED_IN_INVOICE');assert.equal(row.availableCredit,60);assert.equal(canEditSalesReturn(row),false);
 assert.equal(getSettlementStatus({...row,appliedCredit:0,originalInvoiceDeduction:40}),'DEDUCTED_IN_INVOICE');
 assert.equal(getSettlementStatus({...row,appliedCredit:0}),'CREDIT_AVAILABLE');
 assert.equal(getSettlementStatus({...row,status:'CANCELLED'}),'CANCELLED');
});

test('SR table lifecycle shows only Created, Draft, and Cancelled independently of condition or settlement',()=>{
 for(const status of ['GOOD_RETURN','DAMAGED','REJECTED','MIXED','DEDUCTED_IN_INVOICE','PARTIALLY_APPLIED_TO_INVOICE','APPROVED'])assert.equal(getReturnLifecycleStatus({status,settlementStatus:'DEDUCTED_IN_INVOICE'}),'CREATED');
 assert.equal(getReturnLifecycleStatus({status:'DRAFT'}),'DRAFT');
 assert.equal(getReturnLifecycleStatus({status:'CANCELLED'}),'CANCELLED');
 assert.equal(getReturnLifecycleStatus({status:'CANCELED'}),'CANCELLED');
 assert.equal(getReturnLifecycleStatus({status:'GOOD_RETURN',settlementStatus:'CANCELLED'}),'CANCELLED');
});


test('Edit follows detailed conditions and settlement while the table remains Created',()=>{
 const good={status:'GOOD_RETURN',settlementStatus:'CREDIT_AVAILABLE',availableCredit:100};
 const damaged={...good,status:'DAMAGED'};
 const rejected={status:'REJECTED',settlementStatus:'NOT_ADDED_TO_DELIVERY'};
 for(const row of [{status:'DRAFT'},good,damaged,rejected])assert.equal(canEditSalesReturn(row),true);
 for(const row of [{...good,appliedCredit:1},{...damaged,originalInvoiceDeduction:1},{...good,returnType:'REFUND',refundAmount:100},{...rejected,rejectedDeliveryId:3,rejectedDeliveryStatus:'IN_TRANSIT'},{...rejected,rejectedDeliveryId:3,rejectedDeliveryStatus:'DELIVERED'},{...good,status:'CANCELLED'},{...good,editable:false}])assert.equal(canEditSalesReturn(row),false);
 assert.equal(canEditSalesReturn({...rejected,rejectedDeliveryId:3,rejectedDeliveryStatus:'CANCELLED'}),true);
 assert.equal(getReturnLifecycleStatus({...good,appliedCredit:100}),'CREATED');
});

test('mixed SR cannot be edited if any source part is locked even when aggregate credit remains',()=>{
 const unused={status:'DAMAGED',settlementStatus:'CREDIT_AVAILABLE',items:[{conditionType:'DAMAGED'}]};
 const returned={status:'REJECTED',rejectedDeliveryId:2,rejectedDeliveryStatus:'DELIVERED',items:[{conditionType:'REJECTED'}]};
 const row={status:'MIXED',availableCredit:100,items:[...unused.items,...returned.items],documents:[unused,returned]};
 assert.equal(canEditSalesReturn(row),false);
 assert.equal(canEditSalesReturn({...row,documents:[unused,{...returned,rejectedDeliveryStatus:'CANCELLED'}]}),true);
});
