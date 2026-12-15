import React from 'react';
import {invoiceNotes} from '../utils/invoiceNotes';
import {invoiceDiscounts} from '../utils/invoiceDiscounts';
import InvoiceSalesReturns from './InvoiceSalesReturns';
import {packingFields,packingValue} from '../utils/invoicePacking';
import {invoiceReturnTotal,invoiceTotalAfterReturns} from '../utils/invoiceReturns';
import './InvoiceWarehouseBreakdown.css';
import {invoiceAccountSummary} from '../utils/invoiceAccountSummary';
import {advanceOriginLabel, outstandingOriginLabel} from '../utils/invoiceBalanceOrigin';
const money=value=>`LKR ${Number(value || 0).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
export default function InvoiceTotals({invoice,packing=invoice.packing || {}}){
 const notes=invoiceNotes(invoice);
 const account=invoiceAccountSummary(invoice);
 const sections=invoice.warehouseSections || [];
 const discounts=invoiceDiscounts(invoice);
 const netAfterReturns=Math.max(0,invoiceTotalAfterReturns(invoice));
 const carriedOutstandings=(invoice.carriedOutstandings || []).filter(entry=>Number(entry.amount ?? entry.currentRemaining ?? 0)>0);
 const carriedOutstandingTotal=carriedOutstandings.reduce((sum,entry)=>sum+Number(entry.amount ?? entry.currentRemaining ?? 0),0);
 const displayCarryOutstanding=account.carryOutstanding>0?account.carryOutstanding:(account.carryAdvance>0?0:carriedOutstandingTotal);
 const carriedAdvances=(invoice.carriedAdvances || []).filter(entry=>Number(entry.amount ?? entry.currentRemaining ?? 0)>0 || account.advanceApplied>0);
 const carriedAdvanceTotal=carriedAdvances.reduce((sum,entry)=>sum+Number(entry.amount ?? entry.currentRemaining ?? 0),0);
 const displayCarryAdvance=account.carryAdvance>0?account.carryAdvance:(displayCarryOutstanding>0?0:carriedAdvanceTotal);
 const showCarryOrigins=displayCarryAdvance>0 || displayCarryOutstanding>0;
 const immutableTotalToPay=Math.max(0,netAfterReturns+displayCarryOutstanding-displayCarryAdvance-(!showCarryOrigins?account.advanceApplied:0));
 const immutableAdvanceRemaining=Math.max(0,displayCarryAdvance-displayCarryOutstanding-netAfterReturns);
 const finalBalanceLabel=immutableAdvanceRemaining>0?'Advance Available':'Total Amount to Pay';
 const finalBalanceAmount=immutableAdvanceRemaining>0?immutableAdvanceRemaining:immutableTotalToPay;
 const originItems=[...(showCarryOrigins?carriedOutstandings.map(e=>({key:`o-${e.id||e.documentNumber}`,text:outstandingOriginLabel(e),amt:`+ ${money(e.amount ?? e.currentRemaining)}`})):[]),...(showCarryOrigins?carriedAdvances.map(e=>({key:`a-${e.id||e.documentNumber}`,text:advanceOriginLabel(e),amt:`− ${money(e.amount ?? e.currentRemaining)}`})):[])];
 const rows=[['Onhold Bills Total',sections.length?sections.reduce((sum,s)=>sum+Number(s.total || 0),0):invoice.subtotal ?? invoice.netTotal ?? invoice.totalAmount],['Overall Invoice Discount',discounts.overall.amount,'invoice-discount-overall',discounts.overall],['Cash Discount',discounts.cash.amount,'invoice-discount-cash',discounts.cash],['Invoice Total Before Returns',invoice.netTotal ?? invoice.totalAmount],['Sales Return Deduction',invoiceReturnTotal(invoice),'invoice-return-deduction'],...(displayCarryOutstanding>0 || displayCarryAdvance>0?[['Invoice Total',netAfterReturns]]:[['Net Invoice Total',netAfterReturns]]),...(!showCarryOrigins && account.advanceApplied>0?[['Advance Applied',account.advanceApplied]]:[]),...(displayCarryAdvance>0 || displayCarryOutstanding>0?[[displayCarryAdvance>0?'Total Advance Brought Forward':'Total Previous Outstanding',displayCarryAdvance>0?displayCarryAdvance:displayCarryOutstanding]]:[]),...(account.pendingReturnCredit>0?[['Pending Return Credit (On Delivery)',account.pendingReturnCredit,'invoice-pending-return-credit']]:[]),...(showCarryOrigins && finalBalanceAmount>0?[[finalBalanceLabel,finalBalanceAmount,'invoice-payable-total']]:[])];
 const originNotes=(label)=>{
  if(label==='Advance Applied' && !showCarryOrigins && carriedAdvances.length>0){
   return <div className="invoice-origin-subrows">{carriedAdvances.map((e,idx)=><div key={`aa-${e.id||e.documentNumber}-${idx}`} className="invoice-origin-subrow"><span>{advanceOriginLabel(e)}</span><span>{money(e.amount)}</span></div>)}</div>;
  }
  return null;
 };
 return <><InvoiceSalesReturns invoice={invoice}/><div className="invoice-merged-totals"><dl className="invoice-source-totals invoice-summary-card" aria-label="Invoice totals">{rows.map(([label,value,tone,discount])=><React.Fragment key={label}>{(label==='Total Previous Outstanding' || label==='Total Advance Brought Forward') && originItems.length>0 && <div className="invoice-origin-group"><div className="invoice-origin-subrows">{originItems.map(item=><div key={item.key} className="invoice-origin-subrow"><span>{item.text}</span><span>{item.amt}</span></div>)}</div></div>}<div className={tone}><dt>{label}{discount?.percentage && <span className="invoice-discount-rate"> ({discount.percentage})</span>}{originNotes(label)}</dt><dd>{label==='Sales Return Deduction'?'- ':''}{money(value)}</dd></div></React.Fragment>)}</dl><section className="invoice-packing-summary" aria-label="Packing counts by onhold bill"><h4>Overall Packing Count</h4><div className="erp-table-frame"><table className="erp-table"><thead><tr><th>Packing</th>{packingFields.map(([key,label])=><th key={key}>{label}</th>)}</tr></thead><tfoot><tr><th>Total</th>{packingFields.map(([key])=><td key={key}>{packingValue(packing,key)}</td>)}</tr></tfoot></table></div></section></div>{notes && <aside className="invoice-document-notes" aria-label="Invoice notes"><span>Notes</span><p>{notes}</p></aside>}</>;
}
