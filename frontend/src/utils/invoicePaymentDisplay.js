export function invoicePaymentMethod(invoice){
 const method=String(invoice?.paymentMethod || '').trim();
 if(!method || ['CREDIT','PENDING','MIXED'].includes(method.toUpperCase()))return Number(invoice?.cashDiscountAmount || 0)>0?'Cash':'';
 return method.replaceAll('_',' ').toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
}
export function invoicePaymentType(invoice){
 return String(invoice?.paymentType || 'Credit').replaceAll('_',' ').toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
}

export function invoiceDocumentStatus(invoice){
 const status=String(invoice?.status || '').trim().toUpperCase();
 if(['VOIDED','CANCELLED','CANCELED','INVOICE_CANCELLED'].includes(status))return 'CANCELLED';
 if(['COMPLETED','PAID','PARTIAL','CREATED','INVOICE_CREATED'].includes(status) || (!status && invoice?.invoiceNumber))return 'CREATED';
 return status || 'DRAFT';
}

export function invoiceDeliveryBadge(invoice){
 const status=invoice?.deliveryTripStatus || invoice?.deliveryStatus || 'PENDING';
 return {status,label:invoice?.deliveryType==='PICKUP' && status==='DELIVERED'?'Pickup':undefined};
}

// Document labels use only the recorded method; a discount is not a payment.
export function invoicePaymentLabel(invoice={}) {
 const method=invoicePaymentMethod({paymentMethod:invoice.paymentMethod});
 return method==='Cash'?'Cash Payment':method;
}
