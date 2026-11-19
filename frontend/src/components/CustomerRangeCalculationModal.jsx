import React,{useEffect,useState} from 'react';
import {customerMonthlyRangeApi} from '../api/apiClient';
import RecordDetailsModal from './RecordDetailsModal';
import CustomerRangeBadge from './CustomerRangeBadge';
import './CustomerRangeCalculationModal.css';

const money=value=>`LKR ${Number(value || 0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;

export default function CustomerRangeCalculationModal({customer,month,onClose}) {
 const [data,setData]=useState(null),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
 useEffect(()=>{
  let active=true;setData(null);setError('');
  customerMonthlyRangeApi.getCustomerProgress(customer.customerId,null,month)
   .then(response=>{if(active)setData(response.data?.data || response.data);})
   .catch(error=>{if(active)setError(error.response?.data?.message || 'Unable to load the monthly calculation. Please retry.');});
  return()=>{active=false;};
 },[customer.customerId,month,attempt]);
 const fields=data ? [
  ['Reviewed / invoiced onhold bills',`${data.invoiceCount || 0} bills`],
  ['Reviewed bill total before invoice discounts',money(data.reviewedBillTotal)],
  ['Provisional cash discount · awaiting invoice (5%)',`− ${money(data.provisionalCashDiscount)}`],
  ['Actual invoice overall discounts',`− ${money(data.invoiceOverallDiscount)}`],
  ['Actual invoice cash discounts',`− ${money(data.invoiceCashDiscount)}`],
  ['Invoice tax adjustment',money(data.taxAdjustment)],
  ['Total after discounts, before returns',money(data.amountBeforeReturns)],
  ['Approved sales returns this month',`− ${money(data.salesReturns)}`],
  ['Qualifying monthly amount',money(data.monthlyPurchases)],
  ['Current range',<CustomerRangeBadge name={data.currentRangeName} code={data.currentRangeCode}/>],
  ['Next range',data.isHighestRange ? 'Highest range achieved' : data.nextRangeName],
  ['Next target',data.isHighestRange ? '—' : money(data.nextRangeThreshold)],
  ['Target left',data.isHighestRange ? 'LKR 0.00' : money(data.remainingAmount)]
 ] : [];
 return <RecordDetailsModal label="Monthly range calculation" title={customer.customerName} subtitle={`${customer.customerCode || ''} · ${data?.monthLabel || month}`} onClose={onClose} details={fields} className="customer-range-calculation">
  {!data && !error && <p role="status" className="range-calculation-message">Loading monthly calculation...</p>}
  {error && <div className="range-calculation-message"><p role="alert">{error}</p><button className="erp-button" type="button" onClick={()=>setAttempt(value=>value+1)}>Retry</button></div>}
  {data && <div className="range-calculation-source">
   <p className="range-calculation-formula">Reviewed bills after provisional 5% + invoiced bills after actual discounts − this month’s approved returns = qualifying monthly amount. The amount cannot fall below zero.</p>
   <h3>Reviewed / invoiced onhold bills · {data.monthLabel}</h3>
   <p>A bill enters the month of its first completed warehouse review, even if created earlier. Invoicing replaces the provisional 5% with actual overall and cash discounts; the bill stays in its original review month and counts once. Returns are deducted once in their return-date month, including credit already applied to an invoice. Unreviewed, cancelled and voided bills, draft and rejected returns are excluded.</p>
   <div className="erp-table-frame erp-table-scroll"><table className="erp-table" aria-label="Bills included in monthly range"><thead><tr><th>Bill</th><th>First reviewed</th><th>Stage / Invoice</th><th>Reviewed amount</th><th>Overall discount</th><th>Cash discount</th><th>Tax adjustment</th><th>Contribution before returns</th></tr></thead><tbody>
    {(data.reviewedBills || []).map(bill=><tr key={bill.id}><td>{bill.number}</td><td>{bill.date}</td><td>{bill.stage==='INVOICED'?`Invoiced · ${bill.invoiceNumber || '—'}`:'Warehouse reviewed · provisional 5%'}</td><td>{money(bill.amount)}</td><td>{money(bill.overallDiscount)}</td><td>{money(bill.cashDiscount)}</td><td>{money(bill.taxAdjustment)}</td><td>{money(bill.qualifyingAmount)}</td></tr>)}
    {!data.reviewedBills?.length && <tr><td colSpan={8}>No reviewed bills for this month.</td></tr>}
   </tbody></table></div>
  </div>}
 </RecordDetailsModal>;
}
