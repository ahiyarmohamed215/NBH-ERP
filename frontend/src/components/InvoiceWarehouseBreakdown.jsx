import InvoiceTotals from './InvoiceTotals';
import {documentDateTime} from '../utils/documentDateTime';
import React,{useEffect,useState} from 'react';
import {salesApi} from '../api/apiClient';
import {packingFields,packingTotals,packingValue} from '../utils/invoicePacking';
import './InvoiceWarehouseBreakdown.css';
const money=value=>`LKR ${Number(value || 0).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2})}`;

export default function InvoiceWarehouseBreakdown({invoice,onView}){
 const sections=invoice.warehouseSections || [];
 const [billDates,setBillDates]=useState({});
 const missingDates=[...new Set(sections.filter(section=>!section.createdAt).map(section=>section.billId))].filter(id=>id!=null).sort().join(',');
 useEffect(()=>{let active=true;setBillDates({});if(!missingDates)return;Promise.all(missingDates.split(',').map(async id=>{try{const response=await salesApi.getById(id);const bill=response.data?.data || response.data;return [id,bill.createdAt || bill.invoiceDate || ''];}catch{return [id,''];}})).then(rows=>{if(active)setBillDates(Object.fromEntries(rows));});return()=>{active=false;};},[invoice.id,missingDates]);

 const packingBills=[...new Map(sections.map(section=>[String(section.billId),{id:section.billId,number:section.billNumber,packing:section.billPacking || packingTotals(sections.filter(row=>String(row.billId)===String(section.billId)).map(row=>row.packing || {}))}])).values()];
 const packingTotal=packingTotals(packingBills.map(bill=>bill.packing));

 const warehouses=[...new Map(sections.map(section=>[String(section.warehouseId),{id:section.warehouseId,name:section.warehouseName,code:section.warehouseCode}])).values()];
 return <section className="invoice-warehouse-breakdown" aria-label="Invoice by warehouse and onhold bill">
  {warehouses.map(warehouse=><section className="invoice-source-warehouse" key={warehouse.id} aria-label={`Warehouse ${warehouse.name}`}>
   <header><h4>{warehouse.name}</h4><span>{warehouse.code}</span></header>
   {sections.filter(section=>String(section.warehouseId)===String(warehouse.id)).map(section=><article className="invoice-source-bill" key={section.billId}>
    <div className="invoice-source-heading"><div className="invoice-source-identity"><h5>{onView?<button type="button" onClick={()=>onView({id:section.billId})}>{section.billNumber}</button>:section.billNumber}</h5><span>Billed Date: <time>{documentDateTime(section.createdAt || billDates[section.billId] || section.billDate || section.invoiceDate)}</time></span></div><span>{section.items.length} Products</span></div>
    <div className="erp-table-frame erp-table-scroll"><table className="erp-table"><thead><tr>{['Product','Quantity','Unit Price','Line Subtotal','Line Discount %','Line Discount','Line Total'].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>
     {section.items.map((item,index)=><tr key={item.id || index}><td><strong>{item.productName}</strong><small>{item.productSku}</small></td><td>{item.quantity}</td><td>{money(item.unitPrice)}</td><td>{money(Number(item.quantity)*Number(item.unitPrice))}</td><td>{Number(item.discountRate || 0)}%</td><td>{money(Number(item.quantity)*Number(item.unitPrice)-Number(item.totalPrice))}</td><td>{money(item.totalPrice)}</td></tr>)}
    </tbody></table></div>
    <div className="invoice-bill-summary-row">{(section.packing || section.billPacking) && <div className="invoice-source-packing"><strong>{section.packing?'Packing Count:':'Whole Bill Packing:'}</strong>{packingFields.map(([key,label])=><span key={key}>{label} <b>{packingValue(section.packing || section.billPacking,key)}</b></span>)}</div>}<dl className="invoice-source-totals"><div><dt>Subtotal</dt><dd>{money(section.items.reduce((sum,item)=>sum+Number(item.quantity)*Number(item.unitPrice),0))}</dd></div><div><dt>Line Discount</dt><dd>{money(section.items.reduce((sum,item)=>sum+Number(item.quantity)*Number(item.unitPrice)-Number(item.totalPrice),0))}</dd></div>{Number(section.billDiscount)>0 && <div><dt>Additional Onhold Bill Discount</dt><dd>{money(section.billDiscount)}</dd></div>}{Number(section.taxAmount)>0 && <div><dt>Tax</dt><dd>{money(section.taxAmount)}</dd></div>}<div><dt>Net Onhold Bill Total</dt><dd>{money(section.total)}</dd></div></dl>

    </div>
   </article>)}
  </section>)}
  <InvoiceTotals invoice={invoice} packing={packingTotal}/>
 </section>;
}
