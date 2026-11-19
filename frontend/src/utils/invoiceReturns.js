export const invoiceAllocatedReturnTotal=invoice=>(invoice.appliedSalesReturns || []).reduce((sum,row)=>sum+Number(row.amount || 0),0);
export const invoiceDirectReturnTotal=invoice=>Math.max(0,Number(invoice.returnedAmount || 0)-Number(invoice.deferredReturnCreditAmount || 0));
export const invoiceReturnTotal=invoice=>invoiceDirectReturnTotal(invoice)+invoiceAllocatedReturnTotal(invoice);
export const invoiceTotalAfterReturns=invoice=>Number(invoice.netTotal ?? invoice.totalAmount ?? 0)-invoiceReturnTotal(invoice);
export function returnLineAmounts(item){
 const gross=Number(item.grossAmount ?? Number(item.quantity || 0)*Number(item.unitPrice || 0));
 const keys=['posPercentageDiscount','posAmountDiscount','invoiceDiscount','cashDiscount'];
 const tax=Number(item.taxAmount || 0);
 const discount=keys.some(key=>item[key]!=null)?keys.reduce((sum,key)=>sum+Number(item[key] || 0),0):gross+tax-Number(item.totalAmount || 0);
 return {gross,discount,tax,total:Number(item.totalAmount || 0)};
}
