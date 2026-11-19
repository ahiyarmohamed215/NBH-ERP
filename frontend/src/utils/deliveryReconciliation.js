const round=value=>Math.round((Number(value)+Number.EPSILON)*100)/100;
export function invoiceReconciliationSummary(row,entry={},availableAdvance=Number(row.invoice.customerAdvanceBalance || 0)){
 const invoice=row.invoice;
 const payments=entry.payments || [];
 const nonCash=row.hasNonCashPayment || payments.some(payment=>payment.method!=='CASH');
 const base=Number(invoice.subtotal || 0)-Number(invoice.discountAmount || 0);
 const adjustedTotal=nonCash?round(base+round(base*Number(invoice.taxRate || 0)/100)):Number(invoice.netTotal || 0);
 const discountRemoved=round(adjustedTotal-Number(invoice.netTotal || 0));
 let returned=0,invalid=false;
 for(const line of invoice.items || []){
  const value=entry.returns?.[line.id]?.quantity || '';
  const qty=Number(value || 0),max=Number(row.returnable?.[line.id] || 0);
  if(!/^\d*(?:\.\d{0,2})?$/.test(value) || !Number.isFinite(qty) || qty<0 || qty>max)invalid=true;
  const amount=Number(invoice.subtotal)>0?round(Number(line.totalPrice)*qty*adjustedTotal/(Number(line.quantity)*Number(invoice.subtotal))):0;
  returned=round(returned+Math.min(amount,Math.max(0,adjustedTotal-Number(invoice.returnedAmount || 0)-returned)));
 }
 const collected=round(payments.reduce((sum,payment)=>sum+Number(payment.amount || 0),0));
 const signedDue=round(Number(invoice.balanceAmount || 0)+discountRemoved-returned);
 const due=Math.max(0,signedDue);
 for(const payment of payments)if(!/^\d+(?:\.\d{0,2})?$/.test(payment.amount || '') || Number(payment.amount)<=0 || (!['CASH','CHEQUE','BANK_TRANSFER','CARD','ONLINE'].includes(payment.method)) || (payment.method!=='CASH' && !payment.reference?.trim()))invalid=true;
 if((Object.values(entry.returns || {}).some(line=>Number(line.quantity)>0) && !entry.returnReason?.trim()))invalid=true;
 const advanceUsed=round(Math.min(availableAdvance,Math.max(0,due-collected)));
 return {returned,collected,due,advanceUsed,advance:round(Math.max(0,collected-signedDue)),outstanding:round(Math.max(0,due-collected-advanceUsed)),discountRemoved,invalid};
}
export const reconciliationPayload=(rows,entries)=>rows.map(row=>{const entry=entries[row.invoice.id];return {invoiceId:row.invoice.id,expectedVersion:row.invoice.recordVersion,returnReason:entry.returnReason,returns:Object.entries(entry.returns || {}).filter(([,value])=>Number(value.quantity)>0).map(([id,value])=>({invoiceItemId:Number(id),quantity:Number(value.quantity),condition:value.condition || 'RESTOCKABLE'})),payments:(entry.payments || []).map(payment=>({...payment,amount:Number(payment.amount)}))};});

// Allocate the same customer credit once across this trip, in the server's invoice order.
export function tripReconciliationSummaries(rows,entries){
 const available=new Map(),result={};
 for(const row of [...rows].sort((a,b)=>Number(a.invoice.id)-Number(b.invoice.id))){
  const key=row.invoice.customerId ?? `invoice-${row.invoice.id}`;
  const credit=available.has(key)?available.get(key):Number(row.invoice.customerAdvanceBalance || 0);
  const summary=invoiceReconciliationSummary(row,entries[row.invoice.id],credit);
  result[row.invoice.id]=summary;available.set(key,round(credit-summary.advanceUsed+summary.advance));
 }
 return result;
}
