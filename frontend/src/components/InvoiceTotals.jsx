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
 const carriedOutstandings=(invoice.carriedOutstandings || []).filter(entry=>Number(entry.currentRemaining ?? entry.amount ?? 0)>0 || invoice.deliveryStatus==='DELIVERED');
 const carriedAdvances=(invoice.carriedAdvances || []).filter(entry=>Number(entry.currentRemaining ?? entry.amount ?? 0)>0 || account.advanceApplied>0);
 const showCarryOrigins=account.carryAdvance>0 || account.carryOutstanding>0;
 const rows=[['Onhold Bills Total',sections.length?sections.reduce((sum,s)=>sum+Number(s.total || 0),0):invoice.subtotal ?? invoice.netTotal ?? invoice.totalAmount],['Overall Invoice Discount',discounts.overall.amount,'invoice-discount-overall',discounts.overall],['Cash Discount',discounts.cash.amount,'invoice-discount-cash',discounts.cash],['Invoice Total Before Returns',invoice.netTotal ?? invoice.totalAmount],['Sales Return Deduction',invoiceReturnTotal(invoice),'invoice-return-deduction'],...(account.carryOutstanding>0 || account.carryAdvance>0?[['Invoice Total',netAfterReturns]]:[['Net Invoice Total',netAfterReturns]]),...(account.advanceApplied>0?[['Advance Applied',account.advanceApplied]]:[]),...(account.carryAdvance>0 || account.carryOutstanding>0?[[account.carryAdvance>0?'Advance Brought Forward':'Previous Outstanding',account.carryAdvance>0?account.carryAdvance:account.carryOutstanding]]:[]),...(account.pendingReturnCredit>0?[['Pending Return Credit (On Delivery)',account.pendingReturnCredit,'invoice-pending-return-credit']]:[]),...(account.balanceAmount>0?[[account.balanceLabel,account.balanceAmount,'invoice-payable-total']]:[])];
 const originNotes=(label)=>{
  if(label==='Previous Outstanding' || label==='Advance Brought Forward'){
   const items=[...(showCarryOrigins?carriedOutstandings.map(e=>({key:`o-${e.id||e.documentNumber}`,text:outstandingOriginLabel(e),amt:`+ ${money(e.currentRemaining ?? e.amount)}`})):[]),...(showCarryOrigins?carriedAdvances.map(e=>({key:`a-${e.id||e.documentNumber}`,text:advanceOriginLabel(e),amt:`− ${money(e.currentRemaining ?? e.amount)}`})):[])];
   if(!items.length)return null;
   return <div className="invoice-origin-subrows">{items.map(item=><div key={item.key} className="invoice-origin-subrow"><span>{item.text}</span><span>{item.amt}</span></div>)}</div>;
  }
  if(label==='Advance Applied' && !showCarryOrigins && carriedAdvances.length>0){
   return <div className="invoice-origin-subrows">{carriedAdvances.map((e,idx)=><div key={`aa-${e.id||e.documentNumber}-${idx}`} className="invoice-origin-subrow"><span>{advanceOriginLabel(e)}</span><span>{money(e.amount)}</span></div>)}</div>;
  }
  return null;
 };
 return <><InvoiceSalesReturns invoice={invoice}/><div className="invoice-merged-totals"><dl className="invoice-source-totals invoice-summary-card" aria-label="Invoice totals">{rows.map(([label,value,tone,discount])=><div key={label} className={tone}><dt>{label}{discount?.percentage && <span className="invoice-discount-rate"> ({discount.percentage})</span>}{originNotes(label)}</dt><dd>{label==='Sales Return Deduction'?'- ':''}{money(value)}</dd></div>)}</dl><section className="invoice-packing-summary" aria-label="Packing counts by onhold bill"><h4>Overall Packing Count</h4><div className="erp-table-frame"><table className="erp-table"><thead><tr><th>Packing</th>{packingFields.map(([key,label])=><th key={key}>{label}</th>)}</tr></thead><tfoot><tr><th>Total</th>{packingFields.map(([key])=><td key={key}>{packingValue(packing,key)}</td>)}</tr></tfoot></table></div></section></div>{notes && <aside className="invoice-document-notes" aria-label="Invoice notes"><span>Notes</span><p>{notes}</p></aside>}</>;
}
