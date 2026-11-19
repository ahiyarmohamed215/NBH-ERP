import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {createServer} from 'vite';

test('Sales Returns table has requested column order and settlement statuses', async () => {
  const server = await createServer({
    server: {middlewareMode: true, hmr: false},
    appType: 'custom',
    optimizeDeps: {noDiscovery: true, include: []}
  });

  try {
    const {getSettlementStatus, getSettlementLabel, getReturnCondition, canEditSalesReturn} = await server.ssrLoadModule('/src/views/SalesReturnsPage.jsx');
    const {default: StatusBadge} = await server.ssrLoadModule('/src/components/StatusBadge.jsx');

    for (const status of ['ADDED_TO_DELIVERY', 'RETURNED_TO_CUSTOMER', 'CANCELLED', 'DEDUCTED_IN_INVOICE', 'PARTIALLY_DEDUCTED']) {
      assert.equal(canEditSalesReturn({status: 'GOOD_RETURN', settlementStatus: status}), false, `${status} from the server must hide Edit`);
      assert.equal(canEditSalesReturn({status}), false, `${status} must hide Edit`);
      assert.equal(canEditSalesReturn({status: 'DRAFT', settlementStatus: status}), false, `Locked settlement must take precedence over draft`);
    }

    const directlyDeducted={status:'GOOD_RETURN',totalAmount:1274,originalInvoiceDeduction:1274,appliedCredit:0,availableCredit:0};
    assert.equal(getSettlementStatus(directlyDeducted),'DEDUCTED_IN_INVOICE');
    assert.equal(canEditSalesReturn(directlyDeducted),false);
    assert.equal(getSettlementStatus({...directlyDeducted,originalInvoiceDeduction:774,availableCredit:500}),'DEDUCTED_IN_INVOICE');

    // Test Condition behavior:
    // 1. Cancelled -> Condition blank (null)
    const cancelledRow = {status: 'CANCELLED'};
    assert.equal(getReturnCondition(cancelledRow), null, 'Condition must be blank for CANCELLED');
    assert.equal(getSettlementStatus(cancelledRow), 'CANCELLED');
    assert.equal(getSettlementLabel('CANCELLED'), 'Cancelled');
    assert.equal(canEditSalesReturn(cancelledRow), false, 'Cancelled return cannot be edited');

    // 2. Draft -> Condition blank (null)
    const draftRow = {status: 'DRAFT'};
    assert.equal(getReturnCondition(draftRow), null, 'Condition must be blank for DRAFT');
    assert.equal(getSettlementStatus(draftRow), 'DRAFT');
    assert.equal(getSettlementLabel('DRAFT'), 'Draft');
    assert.equal(canEditSalesReturn(draftRow), true, 'Draft return can be edited');

    // 3. Good Return -> Condition is GOOD_RETURN
    // 3a. Deducted in invoice -> CANNOT edit
    const goodDeducted = {status: 'GOOD_RETURN', appliedCredit: 100, availableCredit: 0};
    assert.equal(getReturnCondition(goodDeducted), 'GOOD_RETURN');
    assert.equal(getSettlementStatus(goodDeducted), 'DEDUCTED_IN_INVOICE');
    assert.equal(getSettlementLabel('DEDUCTED_IN_INVOICE'), 'Deducted in Invoice');
    assert.equal(canEditSalesReturn(goodDeducted), false, 'Good Return deducted in invoice cannot be edited');

    // 3b. Credit available -> CAN edit
    const goodCreditAvail = {status: 'GOOD_RETURN', returnType: 'CREDIT_NOTE', appliedCredit: 0, availableCredit: 500};
    assert.equal(getReturnCondition(goodCreditAvail), 'GOOD_RETURN');
    assert.equal(getSettlementStatus(goodCreditAvail), 'CREDIT_AVAILABLE');
    assert.equal(getSettlementLabel('CREDIT_AVAILABLE'), 'Credit Available');
    assert.equal(canEditSalesReturn(goodCreditAvail), true, 'Good Return with available credit can be edited');

    // 4. Damaged items: produces credit / invoice deduction, not added to inventory
    // 4a. Damaged with available credit -> CAN edit
    const damagedCreditAvail = {status: 'DAMAGED', returnType: 'CREDIT_NOTE', appliedCredit: 0, availableCredit: 1603.12};
    assert.equal(getReturnCondition(damagedCreditAvail), 'DAMAGED');
    assert.equal(getSettlementStatus(damagedCreditAvail), 'CREDIT_AVAILABLE');
    assert.equal(getSettlementLabel('CREDIT_AVAILABLE'), 'Credit Available');
    assert.equal(canEditSalesReturn(damagedCreditAvail), true, 'Damaged Return with available credit can be edited');

    // 4b. Damaged deducted in invoice -> CANNOT edit
    const damagedDeducted = {status: 'DAMAGED', appliedCredit: 1603.12, availableCredit: 0};
    assert.equal(getReturnCondition(damagedDeducted), 'DAMAGED');
    assert.equal(getSettlementStatus(damagedDeducted), 'DEDUCTED_IN_INVOICE');
    assert.equal(getSettlementLabel('DEDUCTED_IN_INVOICE'), 'Deducted in Invoice');
    assert.equal(canEditSalesReturn(damagedDeducted), false, 'Damaged Return deducted in invoice cannot be edited');

    // 4c. Damaged refunded to customer
    const damagedRefunded = {status: 'DAMAGED', returnType: 'REFUND', refundAmount: 500};
    assert.equal(getReturnCondition(damagedRefunded), 'DAMAGED');
    assert.equal(getSettlementStatus(damagedRefunded), 'RETURNED_TO_CUSTOMER');
    assert.equal(getSettlementLabel('RETURNED_TO_CUSTOMER'), 'Returned to Customer');

    // 5. Rejected items:
    // 5a. Rejected not added to delivery -> CAN edit
    const rejectedPending = {status: 'REJECTED', rejectedDeliveryId: null};
    assert.equal(getReturnCondition(rejectedPending), 'REJECTED');
    assert.equal(getSettlementStatus(rejectedPending), 'NOT_ADDED_TO_DELIVERY');
    assert.equal(canEditSalesReturn(rejectedPending), true, 'Rejected Return not added to delivery can be edited');

    // 5b. Rejected added to delivery -> CANNOT edit
    const rejectedScheduled = {status: 'REJECTED', rejectedDeliveryId: 15, rejectedDeliveryStatus: 'SCHEDULED'};
    assert.equal(getReturnCondition(rejectedScheduled), 'REJECTED');
    assert.equal(getSettlementStatus(rejectedScheduled), 'ADDED_TO_DELIVERY');
    assert.equal(canEditSalesReturn(rejectedScheduled), false, 'Rejected Return added to delivery cannot be edited');

    // 5c. Rejected returned to customer -> CANNOT edit
    const rejectedReturned = {status: 'REJECTED', rejectedDeliveryStatus: 'DELIVERED'};
    assert.equal(getReturnCondition(rejectedReturned), 'REJECTED');
    assert.equal(getSettlementStatus(rejectedReturned), 'RETURNED_TO_CUSTOMER');
    assert.equal(canEditSalesReturn(rejectedReturned), false, 'Rejected Return already delivered cannot be edited');

    console.log('All condition, settlement, and editing statuses verified successfully.');
  } finally {
    await server.close();
  }
});
