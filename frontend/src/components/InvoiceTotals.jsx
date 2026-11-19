import React from 'react';
import {invoiceNotes} from '../utils/invoiceNotes';
import {invoiceDiscounts} from '../utils/invoiceDiscounts';
import InvoiceSalesReturns from './InvoiceSalesReturns';
import {packingFields,packingValue} from '../utils/invoicePacking';
import {invoiceReturnTotal,invoiceTotalAfterReturns} from '../utils/invoiceReturns';
import './InvoiceWarehouseBreakdown.css';
import {invoiceAccountSummary} from '../utils/invoiceAccountSummary';
const money=value=>`LKR ${Number(value || 0).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
export default function InvoiceTotals({invoice,packing=invoice.packing || {}}){
 const notes=invoiceNotes(invoice);
 const account=invoiceAccountSummary(invoice);
 const sections=invoice.warehouseSections || [];
 const discounts=invoiceDiscounts(invoice);
 const rows=[['Onhold Bills Total',sections.length?sections.reduce((sum,s)=>sum+Number(s.total || 0),0):invoice.subtotal ?? invoice.netTotal ?? invoice.totalAmount],['Overall Invoice Discount',discounts.overall.amount,'invoice-discount-overall',discounts.overall],['Cash Discount',discounts.cash.amount,'invoice-discount-cash',discounts.cash],['Invoice Total Before Returns',invoice.netTotal ?? invoice.totalAmount],['Sales Return Deduction',invoiceReturnTotal(invoice),'invoice-return-deduction'],...(account.carryOutstanding>0 || account.carryAdvance>0?[['Invoice Total',invoiceTotalAfterReturns(invoice)]]:[['Net Invoice Total',invoiceTotalAfterReturns(invoice)]]),...(account.advanceApplied>0?[['Advance Applied',account.advanceApplied]]:[]),...(account.carryAdvance>0 || account.carryOutstanding>0?[[account.carryAdvance>0?'Advance Brought Forward':'Previous Outstanding',account.carryAdvance>0?account.carryAdvance:account.carryOutstanding]]:[]),...(account.balanceAmount>0?[[account.balanceLabel,account.balanceAmount,'invoice-payable-total']]:[])];
 return <><InvoiceSalesReturns invoice={invoice}/><div className="invoice-merged-totals"><dl className="invoice-source-totals invoice-summary-card" aria-label="Invoice totals">{rows.map(([label,value,tone,discount])=><div key={label} className={tone}><dt>{label}{discount?.percentage && <span className="invoice-discount-rate"> ({discount.percentage})</span>}</dt><dd>{label==='Sales Return Deduction'?'- ':''}{money(value)}</dd></div>)}</dl><section className="invoice-packing-summary" aria-label="Packing counts by onhold bill"><h4>Overall Packing Count</h4><div className="erp-table-frame"><table className="erp-table"><thead><tr><th>Packing</th>{packingFields.map(([key,label])=><th key={key}>{label}</th>)}</tr></thead><tfoot><tr><th>Total</th>{packingFields.map(([key])=><td key={key}>{packingValue(packing,key)}</td>)}</tr></tfoot></table></div></section></div>{notes && <aside className="invoice-document-notes" aria-label="Invoice notes"><span>Notes</span><p>{notes}</p></aside>}</>;
}
