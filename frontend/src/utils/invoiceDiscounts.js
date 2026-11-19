const number=value=>Number(value || 0);
export function invoiceDiscounts(invoice){
 const overallAmount=number(invoice.overallDiscountAmount ?? invoice.discountAmount);
 const sections=invoice.warehouseSections || [];
 // Source bill totals include tax. Discount percentages use the value before tax.
 const base=sections.length?sections.reduce((sum,section)=>sum+(section.subtotal!=null?number(section.subtotal)-number(section.billDiscount):number(section.total)-number(section.taxAmount)),0):number(invoice.subtotal)-Math.max(0,number(invoice.discountAmount)-overallAmount);
 const cashAmount=number(invoice.cashDiscountAmount);
 const cashBase=Math.max(0,base-overallAmount);
 const rate=(amount,basis)=>basis>0?`${Number((amount/basis*100).toFixed(2))}%`:(amount===0?'0%':null);
 return {overall:{amount:overallAmount,base,percentage:rate(overallAmount,base)},cash:{amount:cashAmount,base:cashBase,percentage:rate(cashAmount,cashBase)}};
}
