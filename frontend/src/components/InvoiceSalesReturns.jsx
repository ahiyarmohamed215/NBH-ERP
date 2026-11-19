import React from 'react';
import {invoiceReturnTotal,invoiceDirectReturnTotal,returnLineAmounts} from '../utils/invoiceReturns';
import './InvoiceSalesReturns.css';
const money=value=>`LKR ${Number(value || 0).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
export default function InvoiceSalesReturns({invoice}) {
 const directReturns=invoiceDirectReturnTotal(invoice);
 const returns=invoice.appliedSalesReturns || [];
 return <section className="invoice-sales-returns" aria-label="Invoice sales returns">
  <header><h4>Sales Returns</h4><span>{returns.length?`${returns.length} applied - deducted below`:directReturns>0?'Deducted from this invoice':'None applied'}</span></header>
  {returns.length?returns.map((row,index)=><article key={index}>
   <div className="invoice-return-reference"><strong>{row.returnNumber}</strong><span>Credit Note: {row.creditNoteNumber}</span></div>
   {row.items?.length>0 && <div className="erp-table-frame erp-table-scroll"><table className="erp-table"><thead><tr>{['Product / Code','Qty','Unit Price','Subtotal','Discount','Tax / Rounding','Return Line Total'].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{row.items.map((item,i)=>{const a=returnLineAmounts(item);return <tr key={item.id || i}><td><strong>{item.productName}</strong><small>{item.productSku}</small></td><td>{item.quantity}</td><td>{money(item.unitPrice)}</td><td>{money(a.gross)}</td><td>{money(a.discount)}</td><td>{money(a.tax)}</td><td>{money(a.total)}</td></tr>;})}</tbody></table></div>}
   <dl className="invoice-return-subtotal"><div><dt>Return Total</dt><dd>{money(row.totalAmount ?? row.amount)}</dd></div><div><dt>Applied to This Invoice</dt><dd>{money(row.amount)}</dd></div></dl>
  </article>):directReturns>0?<p>Returns deducted from this invoice: {money(directReturns)}</p>:<p>No sales returns applied to this invoice.</p>}
  <dl><div><dt>Total Sales Return Deduction</dt><dd>{money(invoiceReturnTotal(invoice))}</dd></div></dl>
 </section>;
}
