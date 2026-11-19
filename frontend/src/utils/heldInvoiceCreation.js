// Recalculate selected credits against the latest server preview before saving.
export function heldInvoiceCreationOptions(preview,options={}) {
 const discountPercent=Number(options.discountPercent || 0);
 const cashDiscountPercent=Number(options.cashDiscountPercent || 0);
 const base=Number(preview.cashDiscountBase || 0);
 const discountAmount=Math.round(base*discountPercent)/100;
 const discountedBase=Math.max(0,Math.round((base-discountAmount)*100)/100);
 const cashAmount=Math.round(discountedBase*cashDiscountPercent)/100;
 let remaining=(discountAmount>0 || cashAmount>0)?Math.round((discountedBase-cashAmount)*(1+Number(preview.taxRate || 0)/100)*100)/100:Number(preview.totalAmount || 0);
 const selected=new Set((options.selectedReturnCreditIds || []).map(String));
 const returnCredits={};
 for(const credit of preview.returnCredits || []) {
  if(!selected.has(String(credit.id)))continue;
  const amount=Math.round(Math.min(remaining,Number(credit.available || 0))*100)/100;
  if(amount>0){returnCredits[credit.id]=amount;remaining=Math.round((remaining-amount)*100)/100;}
 }
 return {discountPercent,discountAmount,cashDiscountPercent,cashDiscount:cashDiscountPercent>0,returnCredits};
}
