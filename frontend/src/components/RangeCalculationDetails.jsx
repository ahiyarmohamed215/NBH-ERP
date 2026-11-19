import React,{useState} from 'react';
import {FileText,PackageCheck,RotateCcw} from 'lucide-react';
import SearchBar from './SearchBar';
import StatusBadge from './StatusBadge';
const money=value=>`LKR ${Number(value || 0).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const conditionLabel=value=>value==='DAMAGED'?'Damaged':value==='REJECTED'?'Rejected':value==='MIXED'?'Mixed':'Good Return';
const statusLabel=value=>({CREDIT_AVAILABLE:'Credit Available',DEDUCTED_IN_INVOICE:'Deducted in Invoice',PARTIALLY_DEDUCTED:'Deducted in Invoice',RETURNED_TO_CUSTOMER:'Returned to Customer',ADDED_TO_DELIVERY:'Added to Delivery',NOT_ADDED_TO_DELIVERY:'Not Added to Delivery',CANCELLED:'Cancelled'}[value] || value?.replaceAll('_',' ') || '—');
export default function RangeCalculationDetails({calculation}) {
 const [query,setQuery]=useState('');
 if(!calculation)return <p className="pos-range-message">Reopen this view to load the calculation details.</p>;
 const bills=calculation.reviewedBills || [],returns=calculation.salesReturnDocuments || [];
 const pending=bills.filter(row=>row.stage==='WAREHOUSE_REVIEWED'),invoiced=bills.filter(row=>row.stage==='INVOICED');
 const invoiceCount=new Set(invoiced.map(row=>row.invoiceNumber || row.id)).size;
 const matches=row=>[row.number,row.customerName,row.invoiceNumber,row.date,row.condition,row.status,conditionLabel(row.condition),statusLabel(row.status)].some(value=>String(value || '').toLowerCase().includes(query.trim().toLowerCase()));
 const sum=(rows,key)=>rows.reduce((total,row)=>total+Number(row[key] || 0),0);
 const amount=Number(calculation.monthlyPurchases || 0);
 const summary=[['Reviewed bills total',calculation.reviewedBillTotal],['Overall invoice discounts',calculation.invoiceOverallDiscount,'deduction'],['Cash discounts on invoices',calculation.invoiceCashDiscount,'deduction'],['Provisional cash discount (5%)',calculation.provisionalCashDiscount,'deduction'],['Amount before returns',calculation.amountBeforeReturns,'subtotal'],['Sales returns',calculation.salesReturns,'return'],['Qualifying amount',amount,'total']];
 const sourceTable=(rows,created)=>{
  const visible=rows.filter(matches);
  return <div className="erp-table-frame erp-table-scroll"><table className={`erp-table pos-range-source-table ${created?'pos-range-invoice-table':'pos-range-review-table'}`} aria-label={created?'Created invoices':'Warehouse review bills'}><thead><tr>{(created?['Invoice / Onhold bill','Reviewed on','Bill total','Overall discount','Cash discount','Amount counted']:['Onhold bill','Reviewed on','Bill total','Cash discount (5%)','Amount counted']).map(label=><th className="erp-table-heading" key={label}>{label}</th>)}</tr></thead><tbody>{visible.map(row=><tr key={row.id}><td><strong>{created?row.invoiceNumber || row.number:row.number}</strong>{created && row.invoiceNumber && <small>{row.number}</small>}</td><td>{row.date}</td><td>{money(row.amount)}</td>{created && <td>{money(row.overallDiscount)}</td>}<td>{money(row.cashDiscount)}</td><td><strong>{money(row.qualifyingAmount)}</strong></td></tr>)}{!visible.length && <tr><td colSpan={created?6:5} className="pos-range-empty-row">{query?'No matching documents.':created?'No invoices created from reviewed bills in this period.':'No bills are waiting for invoice creation.'}</td></tr>}</tbody><tfoot><tr><td colSpan={created?5:4}>Amount counted from {created?'created invoices':'warehouse review'}</td><td>{money(sum(rows,'qualifyingAmount'))}</td></tr></tfoot></table></div>;
 };
 return <section className="pos-range-calculation" aria-label="Amount calculation">
  <div className="pos-range-documents-toolbar"><div><h3>Documents behind this amount</h3><span>{bills.length} onhold bills · {invoiceCount} invoices · {returns.length} sales returns</span></div><SearchBar value={query} onChange={event=>setQuery(event.target.value)} onClear={()=>setQuery('')} ariaLabel="Find range documents" placeholder="Find bill, invoice, return or date…" style={{flex:'0 1 330px',minWidth:180}}/></div>
  <div className="pos-range-document-section" data-kind="review"><header><div><PackageCheck size={17}/><h4>Warehouse review bills</h4><span>{pending.length} bills awaiting invoice</span></div><strong>{money(sum(pending,'qualifyingAmount'))}</strong></header>{sourceTable(pending,false)}</div>
  <div className="pos-range-document-section" data-kind="invoice"><header><div><FileText size={17}/><h4>Created invoices</h4><span>{invoiceCount} invoices · {invoiced.length} source bills</span></div><strong>{money(sum(invoiced,'qualifyingAmount'))}</strong></header>{sourceTable(invoiced,true)}</div>
  <div className="pos-range-document-section" data-kind="return"><header><div><RotateCcw size={17}/><h4>Sales returns</h4><span>{returns.length} returns in this period</span></div><strong>− {money(calculation.salesReturns)}</strong></header>
   <div className="erp-table-frame erp-table-scroll"><table className="erp-table pos-range-return-table" aria-label="Returns deducted from progress"><thead><tr>{['Return number','Customer','Return amount','Date','Invoice','Condition','Status'].map(label=><th className="erp-table-heading" key={label}>{label}</th>)}</tr></thead><tbody>{returns.filter(matches).map(row=><tr key={row.id}><td><strong>{row.number}</strong></td><td>{row.customerName || '—'}</td><td>− {money(row.amount)}</td><td>{row.date}</td><td>{row.invoiceNumber || '—'}</td><td><StatusBadge status={row.condition || 'GOOD_RETURN'} label={conditionLabel(row.condition)}/></td><td><StatusBadge status={row.status || 'CREDIT_AVAILABLE'} label={statusLabel(row.status)}/></td></tr>)}{!returns.filter(matches).length && <tr><td colSpan={7} className="pos-range-empty-row">{query?'No matching sales returns.':'No sales returns in this period. Deduction: '+money(0)}</td></tr>}</tbody></table></div>
  </div>
  <div className="pos-range-calculation-bottom">
   <dl className="pos-range-equation" aria-label="Calculation totals">{summary.map(([label,value,tone])=><div key={label} data-tone={tone}><dt>{label}</dt><dd>{['deduction','return'].includes(tone)?'− ':''}{money(value)}</dd></div>)}</dl>
  </div>
 </section>;
}
