import {invoiceTotalAfterReturns,invoiceAllocatedReturnTotal} from './invoiceReturns.js';
const amount=value=>Math.max(0,Math.round((Number(value || 0)+Number.EPSILON)*100)/100);
export function invoiceAccountSummary(invoice={}) {
 const netTotal=amount(invoiceTotalAfterReturns(invoice)),paid=amount(invoice.paidAmount);
 const invoiceDue=amount(invoice.balanceAmount ?? netTotal-paid+invoiceAllocatedReturnTotal(invoice));
 const delivered=invoice.deliveryStatus==='DELIVERED' && ['COMPLETED','PARTIAL','PAID'].includes(invoice.status);
 const outstanding=amount(invoice.customerOutstandingBalance ?? Number(invoice.previousOutstandingBalance || 0)+(delivered?invoiceDue:0));
 const previousOutstanding=amount(invoice.previousOutstandingBalance ?? outstanding-(delivered?invoiceDue:0));
 const advance=amount(invoice.customerAdvanceBalance ?? invoice.advanceBalance);
 const totalToPay=amount(previousOutstanding+invoiceDue-advance);
 const advanceRemaining=amount(advance-previousOutstanding-invoiceDue);
 const balanceLabel=advanceRemaining>0?'Advance Available':'Outstanding Balance';
 const balanceAmount=advanceRemaining>0?advanceRemaining:totalToPay;
 const carryOutstanding=amount(previousOutstanding-advance),carryAdvance=amount(advance-previousOutstanding);
 return {balanceLabel,balanceAmount,carryOutstanding,carryAdvance,netTotal,paid,advanceApplied:amount(invoice.advanceAppliedAmount),invoiceDue,previousOutstanding,outstanding,advance,totalToPay,advanceRemaining};
}
