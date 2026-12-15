const round=value=>Math.round((Number(value)+Number.EPSILON)*100)/100;

function allocateOutstandingPayments(outstandingInvoices=[],payments=[],invoiceDue=0,invoiceNumber='Current invoice'){
 const priorState=outstandingInvoices.map(prior=>{
  const original=round(Number(prior.balanceAmount ?? prior.netTotal ?? 0));
  return {
   invoiceId:prior.invoiceId,
   invoiceNumber:prior.invoiceNumber,
   invoiceDate:prior.invoiceDate,
   netTotal:round(Number(prior.netTotal ?? original)),
   balanceAmount:original,
   paidNow:0,
   remaining:original,
   status:original<=0?'PAID':'UNPAID',
  };
 });
 const paymentBreakdowns={};
 let settledPriorTotal=0,collectedForInvoice=0,invoiceDueRemaining=Math.max(0,round(invoiceDue));
 for(const payment of payments){
  const key=payment.id ?? `${payment.method}-${payment.amount}-${Object.keys(paymentBreakdowns).length}`;
  const entries=[];
  let left=round(Number(payment.amount || 0));
  const useFifo=priorState.length>0 && payment.settlePreviousOutstanding!==false;
  if(useFifo){
   for(const prior of priorState){
    if(left<=0)break;
    if(prior.remaining<=0)continue;
    const applied=round(Math.min(left,prior.remaining));
    prior.paidNow=round(prior.paidNow+applied);
    prior.remaining=round(prior.remaining-applied);
    prior.status=prior.remaining<=0?'PAID':prior.paidNow>0?'PARTIAL':'UNPAID';
    settledPriorTotal=round(settledPriorTotal+applied);
    left=round(left-applied);
    entries.push({invoiceId:prior.invoiceId,invoiceNumber:prior.invoiceNumber,amount:applied,isPrior:true});
   }
  }
  if(left>0){
   collectedForInvoice=round(collectedForInvoice+left);
   const appliedCurrent=invoiceDueRemaining>0?round(Math.min(left,invoiceDueRemaining)):0;
   if(appliedCurrent>0){
    invoiceDueRemaining=round(invoiceDueRemaining-appliedCurrent);
    entries.push({invoiceNumber,amount:appliedCurrent,isPrior:false});
   }
   const excess=round(left-appliedCurrent);
   if(excess>0)entries.push({invoiceNumber:'Advance credit',amount:excess,isAdvance:true});
  }
  paymentBreakdowns[key]=entries;
 }
 return {priorState,settledPriorTotal,collectedForInvoice,paymentBreakdowns};
}

export function invoiceReconciliationSummary(row,entry={},availableAdvance=Number(row.invoice.previousAdvanceBalance ?? row.invoice.customerAdvanceBalance ?? 0)){
 const invoice=row.invoice;
 const payments=entry.payments || [];
 const carriedFallback=(invoice.carriedOutstandings || [])
  .filter(item=>Number(item.currentRemaining ?? item.amount ?? 0)>0)
  .map(item=>({
   invoiceId:item.sourceInvoiceId ?? item.id,
   invoiceNumber:item.sourceInvoiceNumber || item.documentNumber || 'Invoice',
   invoiceDate:item.sourceInvoiceDate || item.documentDate || null,
   netTotal:Number(item.currentRemaining ?? item.amount ?? 0),
   balanceAmount:Number(item.currentRemaining ?? item.amount ?? 0),
  }));
 const outstandingInvoices=(row.outstandingInvoices && row.outstandingInvoices.length)?row.outstandingInvoices:carriedFallback;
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
 const previousOutstanding=round(outstandingInvoices.length
  ? outstandingInvoices.reduce((sum,prior)=>sum+Number(prior.balanceAmount ?? prior.netTotal ?? 0),0)
  : Number(invoice.previousOutstandingBalance || 0));
 const appliedReturnCredit=round(
  (invoice.appliedSalesReturns || []).reduce((sum,row)=>sum+Number(row.amount || 0),0)
  + Number(invoice.returnedAmount || 0)
 );
 const allocation=allocateOutstandingPayments(outstandingInvoices,payments,due,invoice.invoiceNumber);
 let priorLeft=round(Math.max(0,previousOutstanding-allocation.settledPriorTotal));
 const advanceForPrior=round(Math.min(availableAdvance,priorLeft));
 if(advanceForPrior>0){
  let adv=advanceForPrior;
  for(const prior of allocation.priorState){
   if(adv<=0)break;
   if(prior.remaining<=0)continue;
   const take=round(Math.min(adv,prior.remaining));
   prior.paidNow=round(prior.paidNow+take);
   prior.remaining=round(prior.remaining-take);
   prior.status=prior.remaining<=0?'PAID':prior.paidNow>0?'PARTIAL':'UNPAID';
   adv=round(adv-take);
  }
  priorLeft=round(Math.max(0,priorLeft-advanceForPrior));
 }
 const previousOutstandingRemaining=priorLeft;
 const collectedForInvoice=allocation.collectedForInvoice;
 const advanceRemainingAfterPrior=round(Math.max(0,availableAdvance-advanceForPrior));
 const netInvoiceDueAfterAdvance=round(Math.max(0,signedDue-advanceRemainingAfterPrior));
 const advanceUsed=round(Math.min(advanceRemainingAfterPrior,Math.max(0,due)));
 const outstanding=round(Math.max(0,due-collectedForInvoice-advanceUsed));
 const totalToPay=round(Math.max(0,previousOutstanding+due-availableAdvance));
 const totalRemaining=round(previousOutstandingRemaining+outstanding);
 const minimumToDeliver=round(Math.max(0,previousOutstanding-advanceForPrior));
 const excess=round(Math.max(0,collectedForInvoice-netInvoiceDueAfterAdvance));
 return {
  returned,collected,collectedForInvoice,due,advanceUsed,advanceUsedOnPrior:advanceForPrior,
  advance:excess,
  paidMoreAmount:excess,
  appliedReturnCredit,
  minimumToDeliver,
  outstanding,previousOutstanding,previousOutstandingRemaining,
  settledPriorTotal:round(allocation.settledPriorTotal+advanceForPrior),
  outstandingAllocations:allocation.priorState,
  paymentBreakdowns:allocation.paymentBreakdowns,
  totalToPay,totalRemaining,discountRemoved,invalid,
 };
}
export const reconciliationPayload=(rows,entries)=>rows.map(row=>{const entry=entries[row.invoice.id];return {invoiceId:row.invoice.id,expectedVersion:row.invoice.recordVersion,returnReason:entry.returnReason,returns:Object.entries(entry.returns || {}).filter(([,value])=>Number(value.quantity)>0).map(([id,value])=>({invoiceItemId:Number(id),quantity:Number(value.quantity),condition:value.condition || 'RESTOCKABLE'})),payments:(entry.payments || []).map(payment=>({...payment,amount:Number(payment.amount)}))};});

// Allocate the same customer credit once across this trip, in the server's invoice order.
export function tripReconciliationSummaries(rows,entries){
 const available=new Map(),tripExcess=new Map(),result={};
 for(const row of [...rows].sort((a,b)=>Number(a.invoice.id)-Number(b.invoice.id))){
  const key=row.invoice.customerId ?? `invoice-${row.invoice.id}`;
  const hasExplicitCarry=row.invoice.previousAdvanceBalance!=null;
  const credit=hasExplicitCarry
   ? round(Number(row.invoice.previousAdvanceBalance || 0)+Number(tripExcess.get(key) || 0))
   : (available.has(key)?available.get(key):Number(row.invoice.customerAdvanceBalance || 0));
  const summary=invoiceReconciliationSummary(row,entries[row.invoice.id],credit);
  result[row.invoice.id]=summary;
  if(hasExplicitCarry){
   const remainingExcess=round(Math.max(0,Number(tripExcess.get(key) || 0)-summary.advanceUsed+summary.advance));
   tripExcess.set(key,remainingExcess);
  }else{
   available.set(key,round(credit-summary.advanceUsed+summary.advance));
  }
 }
 return result;
}
