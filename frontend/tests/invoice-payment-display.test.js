import test from 'node:test';import assert from 'node:assert/strict';
import {invoicePaymentMethod,invoicePaymentLabel,invoicePaymentType,invoiceDocumentStatus,invoiceDeliveryBadge} from '../src/utils/invoicePaymentDisplay.js';
test('payment method is blank until recorded, with cash inferred from a cash discount',()=>{
 assert.equal(invoicePaymentType({paymentType:'CREDIT'}),'Credit');
 assert.equal(invoicePaymentMethod({paymentMethod:'CREDIT'}),'');
 assert.equal(invoicePaymentMethod({}),'');
 assert.equal(invoicePaymentMethod({paymentMethod:'BANK_TRANSFER'}),'Bank Transfer');
 assert.equal(invoicePaymentMethod({paymentMethod:'CASH'}),'Cash');
 assert.equal(invoicePaymentMethod({cashDiscountAmount:'250.00',paymentStatus:'PENDING'}),'Cash');
 assert.equal(invoicePaymentMethod({cashDiscountAmount:250,paymentMethod:'CREDIT'}),'Cash');
 assert.equal(invoicePaymentMethod({cashDiscountAmount:0,paymentMethod:'PENDING'}),'');
 assert.equal(invoicePaymentMethod({cashDiscountAmount:250,paymentMethod:'CARD'}),'Card');
});

test('invoice lifecycle is separate from collection status',()=>{
 for(const status of ['COMPLETED','PAID','PARTIAL'])assert.equal(invoiceDocumentStatus({status}),'CREATED');
 for(const status of ['VOIDED','CANCELLED'])assert.equal(invoiceDocumentStatus({status}),'CANCELLED');
});

test('invoice delivery badges use the actual trip lifecycle',()=>{
 assert.equal(invoiceDeliveryBadge({deliveryStatus:'OUT_FOR_DELIVERY',deliveryTripStatus:'SCHEDULED'}).status,'SCHEDULED');
 assert.equal(invoiceDeliveryBadge({deliveryStatus:'OUT_FOR_DELIVERY',deliveryTripStatus:'IN_TRANSIT'}).status,'IN_TRANSIT');
 assert.equal(invoiceDeliveryBadge({deliveryTripStatus:'RESCHEDULED'}).status,'RESCHEDULED');
 assert.deepEqual(invoiceDeliveryBadge({deliveryTripStatus:'DELIVERED',deliveryType:'PICKUP'}),{status:'DELIVERED',label:'Pickup'});
 assert.equal(invoiceDeliveryBadge({}).status,'PENDING');
});

test('document labels show Cash Payment and leave unrecorded methods blank',()=>{
 assert.equal(invoicePaymentLabel({paymentMethod:'CASH'}),'Cash Payment');
 assert.equal(invoicePaymentLabel({paymentMethod:'  '}),'');
 assert.equal(invoicePaymentLabel({cashDiscountAmount:250}),'');
 assert.equal(invoicePaymentLabel({paymentMethod:'CREDIT',cashDiscountAmount:250}),'');
 assert.equal(invoicePaymentLabel({paymentMethod:'BANK_TRANSFER'}),'Bank Transfer');
});
