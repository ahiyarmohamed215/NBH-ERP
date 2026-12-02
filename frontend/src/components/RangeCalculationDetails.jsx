import React,{useState} from 'react';
import {FileText,PackageCheck,RotateCcw} from 'lucide-react';
import SearchBar from './SearchBar';
import StatusBadge from './StatusBadge';

const money=value=>`LKR ${Number(value || 0).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const roundMoney=value=>Math.round(Number(value || 0)*100)/100;
const conditionLabel=value=>value==='DAMAGED'?'Damaged':value==='REJECTED'?'Rejected':value==='MIXED'?'Mixed':'Good Return';
const statusLabel=value=>({CREDIT_AVAILABLE:'Credit Available',DEDUCTED_IN_INVOICE:'Deducted in Invoice',PARTIALLY_DEDUCTED:'Deducted in Invoice',RETURNED_TO_CUSTOMER:'Returned to Customer',ADDED_TO_DELIVERY:'Added to Delivery',NOT_ADDED_TO_DELIVERY:'Not Added to Delivery',CANCELLED:'Cancelled'}[value] || value?.replaceAll('_',' ') || '—');
const groupInvoicedRows=rows=>{
 const map=new Map();
 for(const row of rows){
  const key=row.invoiceNumber?`inv:${row.invoiceNumber}`:`bill:${row.id}`;
  const existing=map.get(key);
  if(!existing){
   map.set(key,{
    id:key,
    number:row.invoiceNumber || row.number,
    invoiceNumber:row.invoiceNumber || row.number,
    dates:row.date?[row.date]:[],
    amount:roundMoney(row.amount),
    overallDiscount:roundMoney(row.overallDiscount),
    cashDiscount:roundMoney(row.cashDiscount),
    qualifyingAmount:roundMoney(row.qualifyingAmount),
   });
  } else {
   if(row.date && !existing.dates.includes(row.date))existing.dates.push(row.date);
   existing.amount=roundMoney(existing.amount+Number(row.amount || 0));
   existing.overallDiscount=roundMoney(existing.overallDiscount+Number(row.overallDiscount || 0));
   existing.cashDiscount=roundMoney(existing.cashDiscount+Number(row.cashDiscount || 0));
   existing.qualifyingAmount=roundMoney(existing.qualifyingAmount+Number(row.qualifyingAmount || 0));
  }
 }
 return [...map.values()].map(entry=>{
  const sorted=[...entry.dates].sort();
  return {...entry,date:sorted.length>1?`${sorted[0]} – ${sorted.at(-1)}`:(sorted[0] || '—')};
 });
};

export default function RangeCalculationDetails({calculation, showSearch = true}) {
 const [query,setQuery]=useState('');
 if(!calculation)return <p className="pos-range-message">Reopen this view to load the calculation details.</p>;

 const bills=calculation.reviewedBills || [],returns=calculation.salesReturnDocuments || [];
 const pending=bills.filter(row=>row.stage==='WAREHOUSE_REVIEWED'),invoiced=bills.filter(row=>row.stage==='INVOICED');
 const invoiceRows=groupInvoicedRows(invoiced);
 const matches=row=>[row.number,row.customerName,row.invoiceNumber,row.date,row.condition,row.status,conditionLabel(row.condition),statusLabel(row.status)].some(value=>String(value || '').toLowerCase().includes(query.trim().toLowerCase()));
 const sum=(rows,key)=>rows.reduce((total,row)=>total+Number(row[key] || 0),0);
 const amount=Number(calculation.monthlyPurchases || 0);

 const invoiceOverallDisc=invoiced.length?sum(invoiced,'overallDiscount'):Number(calculation.invoiceOverallDiscount || 0);
 const invoiceCashDisc=invoiced.length?sum(invoiced,'cashDiscount'):Number(calculation.invoiceCashDiscount || 0);
 const reviewCashDisc=pending.length?sum(pending,'cashDiscount'):Number(calculation.provisionalCashDiscount || 0);

 const reviewSubtotal=calculation.warehouseReviewBillTotal!=null
  ?Number(calculation.warehouseReviewBillTotal)
  :pending.length
  ?sum(pending,'amount')
  :reviewCashDisc>0
  ?Math.round((reviewCashDisc/0.05)*100)/100
  :0;
 const invoiceSubtotal=calculation.invoiceBillTotal!=null
  ?Number(calculation.invoiceBillTotal)
  :invoiced.length
  ?sum(invoiced,'amount')
  :Math.max(0,Number(calculation.reviewedBillTotal || 0)-reviewSubtotal);

 const reviewNetTotal=calculation.warehouseReviewNetTotal!=null
  ?Number(calculation.warehouseReviewNetTotal)
  :pending.length
  ?sum(pending,'qualifyingAmount')
  :Math.max(0,reviewSubtotal-reviewCashDisc);
 const invoiceNetTotal=calculation.invoiceNetTotal!=null
  ?Number(calculation.invoiceNetTotal)
  :invoiced.length
  ?sum(invoiced,'qualifyingAmount')
  :Math.max(0,invoiceSubtotal-invoiceOverallDisc-invoiceCashDisc);

 const amountBeforeReturns=Number(calculation.amountBeforeReturns ?? (reviewNetTotal+invoiceNetTotal));
 const accountingTotals=[
  ['Warehouse review bills',money(reviewNetTotal)],
  ['Created invoices',money(invoiceNetTotal)],
  ['Subtotal before returns',money(amountBeforeReturns),'subtotal'],
  ['Less: Sales returns',`− ${money(calculation.salesReturns)}`,'deduction'],
  ['Qualifying amount',money(amount),'total'],
 ];

 const sourceTable=(rows,created)=>{
  const visible=rows.filter(matches);
  const totalSubtotal=sum(rows,'amount');
  const totalOverall=sum(rows,'overallDiscount');
  const totalCash=sum(rows,'cashDiscount');
  const totalNet=sum(rows,'qualifyingAmount');
  return <div className="erp-table-frame erp-table-scroll">
   <table className={`erp-table pos-range-source-table ${created?'pos-range-invoice-table':'pos-range-review-table'}`} aria-label={created?'Created invoices':'Warehouse review bills'}>
    <thead>
     <tr>
      {(created
       ?['Invoice','Reviewed on','Subtotal','Overall discount','Cash discount','Net total']
       :['Onhold bill','Reviewed on','Subtotal','Cash discount (5%)','Net total']
      ).map(label=><th className="erp-table-heading" key={label}>{label}</th>)}
     </tr>
    </thead>
    <tbody>
     {visible.map(row=><tr key={row.id}>
      <td><strong>{created?row.invoiceNumber || row.number:row.number}</strong></td>
      <td>{row.date}</td>
      <td>{money(row.amount)}</td>
      {created && <td>{money(row.overallDiscount)}</td>}
      <td>{money(row.cashDiscount)}</td>
      <td><strong>{money(row.qualifyingAmount)}</strong></td>
     </tr>)}
     {!visible.length && <tr><td colSpan={created?6:5} className="pos-range-empty-row">{query?'No matching documents.':created?'No invoices created from reviewed bills in this period.':'No bills are waiting for invoice creation.'}</td></tr>}
    </tbody>
    <tfoot>
     <tr>
      <td colSpan={2}>Total</td>
      <td><strong>{money(totalSubtotal)}</strong></td>
      {created && <td><strong>{money(totalOverall)}</strong></td>}
      <td><strong>{money(totalCash)}</strong></td>
      <td><strong>{money(totalNet)}</strong></td>
     </tr>
    </tfoot>
   </table>
  </div>;
 };

 return <section className="pos-range-calculation" aria-label="Amount calculation">
  <div className="pos-range-documents-toolbar"><div><h3>Documents behind this amount</h3><span>{pending.length} review bills · {invoiceRows.length} invoices · {returns.length} sales returns</span></div>{showSearch && <SearchBar value={query} onChange={event=>setQuery(event.target.value)} onClear={()=>setQuery('')} ariaLabel="Find range documents" placeholder="Find bill, invoice, return or date…" style={{flex:'0 1 330px',minWidth:180}}/>}</div>

  <div className="pos-range-document-section" data-kind="review">
   <header>
    <div><PackageCheck size={17}/><h4>Warehouse review bills</h4><span>{pending.length} {pending.length===1?'bill':'bills'} awaiting invoice</span></div>
   </header>
   {sourceTable(pending,false)}
  </div>

  <div className="pos-range-document-section" data-kind="invoice">
   <header>
    <div><FileText size={17}/><h4>Created invoices</h4><span>{invoiceRows.length} {invoiceRows.length===1?'invoice':'invoices'}</span></div>
   </header>
   {sourceTable(invoiceRows,true)}
  </div>

  <div className="pos-range-document-section" data-kind="return">
   <header><div><RotateCcw size={17}/><h4>Sales returns</h4><span>{returns.length} returns in this period</span></div><strong>− {money(calculation.salesReturns)}</strong></header>
   <div className="erp-table-frame erp-table-scroll"><table className="erp-table pos-range-return-table" aria-label="Returns deducted from progress"><thead><tr>{['Return number','Customer','Return amount','Date','Invoice','Condition','Status'].map(label=><th className="erp-table-heading" key={label}>{label}</th>)}</tr></thead><tbody>{returns.filter(matches).map(row=><tr key={row.id}><td><strong>{row.number}</strong></td><td>{row.customerName || '—'}</td><td>− {money(row.amount)}</td><td>{row.date}</td><td>{row.invoiceNumber || '—'}</td><td><StatusBadge status={row.condition || 'GOOD_RETURN'} label={conditionLabel(row.condition)}/></td><td><StatusBadge status={row.status || 'CREDIT_AVAILABLE'} label={statusLabel(row.status)}/></td></tr>)}{!returns.filter(matches).length && <tr><td colSpan={7} className="pos-range-empty-row">{query?'No matching sales returns.':'No sales returns in this period. Deduction: '+money(0)}</td></tr>}</tbody></table></div>
  </div>

  <div className="pos-range-calculation-bottom">
   <dl className="pos-range-accounting-totals" aria-label="Calculation totals">
    {accountingTotals.map(([label,value,tone])=><div className="pos-range-accounting-row" key={label} data-tone={tone}>
     <dt>{label}</dt>
     <dd>{value}</dd>
    </div>)}
   </dl>
  </div>
 </section>;
}
