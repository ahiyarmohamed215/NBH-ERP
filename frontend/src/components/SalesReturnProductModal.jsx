import React,{useState,useRef} from 'react';
import {createPortal} from 'react-dom';
import RecordDetailsModal from './RecordDetailsModal';
import StatusBadge from './StatusBadge';
import InvoiceViewModal from './InvoiceViewModal';
import {salesReturnItemState} from './SalesReturnDetailsModal';
import {salesReturnDiscountAmount,salesReturnCalculation} from '../utils/salesReturnCalculation';
import {conditionLabel,getSettlementLabel,getReturnLifecycleStatus,extractCancellationReason} from '../utils/salesReturnStatus';
import {returnMoney} from '../utils/salesReturnPlan';
import {salesReturnApi} from '../api/apiClient';
import {Edit2,RotateCcw,Package,FileText,AlertTriangle} from 'lucide-react';
import './SalesReturnProductModal.css';

function sourceInvoiceId(record,item){
 if(item.conditionType==='REJECTED')return null;
 if(item.invoiceId)return item.invoiceId;
 const source=record.documents?.find(part=>part.items?.some(line=>item.id!=null?line.id===item.id:line.invoiceItemId===item.invoiceItemId && line.productId===item.productId));
 if(source?.invoiceId)return source.invoiceId;
 return !item.invoiceNumber || item.invoiceNumber===record.invoiceNumber?record.invoiceId:null;
}

export default function SalesReturnProductModal({record,item,onClose,onPrint,onEdit,onCancel,canManage=false}){
 if(!record || !item)return null;

 const [invoice,setInvoice]=useState(null);
 const [loadingInvoice,setLoadingInvoice]=useState(false);
 const [invoiceError,setInvoiceError]=useState('');
 const invoiceRequest=useRef(false);

 const openInvoice=async()=>{
  const id=sourceInvoiceId(record,item);
  if(!id || invoiceRequest.current)return;
  invoiceRequest.current=true;
  setLoadingInvoice(true);
  setInvoiceError('');
  try{
   const response=await salesReturnApi.invoiceDetails(null,record.customerId,id);
   const detail=response.data?.data || response.data;
   if(!detail?.id)throw new Error('Could not load source invoice. Try again.');
   setInvoice(detail);
  }catch(error){
   setInvoiceError(error.response?.data?.message || error.message || 'Could not load source invoice.');
  }finally{
   invoiceRequest.current=false;
   setLoadingInvoice(false);
  }
 };

 const lifecycle=getReturnLifecycleStatus(record);
 const state=salesReturnItemState(record,item);
 const discount=salesReturnDiscountAmount(item);
 const invoiceId=sourceInvoiceId(record,item);

 const unitPrice = Number(item.unitPrice ?? item.originalUnitPrice ?? 0);
 const quantity = Number(item.quantity ?? 0);
 const grossAmount = Number(item.grossAmount != null ? item.grossAmount : unitPrice * quantity);
 const posDiscount = Number(item.posAmountDiscount || 0) + Number(item.posPercentageDiscount || 0) || Number(item.posDiscount || 0);
 const invoiceDiscount = Number(item.invoiceDiscount || 0);
 const cashDiscount = Number(item.cashDiscount || 0);
 const totalDiscount = Number(discount != null ? discount : (posDiscount + invoiceDiscount + cashDiscount));
 const returnAmount = Number(item.totalAmount != null ? item.totalAmount : Math.max(0, grossAmount - totalDiscount));

 const soldQty = item.soldQuantity != null ? item.soldQuantity : (item.invoiceSoldQuantity != null ? item.invoiceSoldQuantity : null);
 const availableQty = item.availableQuantity != null ? item.availableQuantity : null;
 const invoiceDate = item.invoiceDate || null;

 const symbol = (
  <div className="grn-inspection-symbol" style={{background:'#f0f9ff',color:'#0284c7',borderRadius:'8px',width:'40px',height:'40px',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,marginTop:'2px'}}>
   <Package size={22} strokeWidth={1.8}/>
  </div>
 );

 const details=[
  ['Product',item.productName || '—'],
  ['Product code / SKU',item.productSku || item.productId || '—'],
  ['Quantity',`${item.quantity ?? 0}${item.unitOfMeasure?' '+item.unitOfMeasure:''}`],
  ['Unit price',returnMoney(unitPrice)],
  ['Gross amount',returnMoney(grossAmount)],
  ['Discount',discount!=null?returnMoney(discount):'—'],
  ['Return amount',returnMoney(returnAmount)],
  ['Customer',record.customerName || '—'],
  ['Customer code',record.customerCode || '—'],
  ['Source invoice',item.invoiceNumber ? (invoiceId ? <button type="button" className="sales-return-invoice-link" disabled={loadingInvoice} onClick={openInvoice}>{loadingInvoice?'Loading…':item.invoiceNumber}</button> : item.invoiceNumber) : '—'],
  ...(invoiceDate ? [['Invoice Date', invoiceDate]] : []),
  ...(soldQty != null ? [['Invoice Sold Qty', soldQty]] : []),
  ...(availableQty != null ? [['Qty Available in Invoice', availableQty]] : []),
  ['Return date',record.returnDate || '—'],
  ['Restocked',item.isRestocked ? 'Yes' : (state.condition === 'REJECTED' ? 'Not Restocked (Rejected)' : 'No')],
  ['Warehouse',record.warehouseName || record.warehouseCode || '—'],
  ['Reason',item.reason || record.reason || '—', true],
  ...(lifecycle === 'CANCELLED' ? [['Cancellation Reason', extractCancellationReason(record) || record.cancelReason || record.reason || 'Cancelled', true]] : [])
 ];

 const badge=<span className="sr-product-modal-badges">
  <StatusBadge status={state.condition} label={conditionLabel(state.condition)}/>
  <StatusBadge status={state.status} label={getSettlementLabel(state.status)}/>
 </span>;

 const actions=[];
 if(canManage && state.editable)actions.push(
  <button key="edit" type="button" className="btn btn-glass erp-button" aria-label="Edit return product" onClick={()=>onEdit?.(item)}><Edit2 size={14}/> {lifecycle==='DRAFT'?'Edit Draft':'Edit Return'}</button>
 );
 if(canManage && lifecycle!=='CANCELLED')actions.push(
  <button key="cancel" type="button" className="btn btn-glass erp-button purchase-inspection-danger" data-tone="danger" aria-label="Cancel sales return" onClick={onCancel}><RotateCcw size={14}/> {lifecycle==='DRAFT'?'Cancel Draft':'Cancel Return'}</button>
 );

 const actionSection=actions.length>0?(
  <div className="purchase-inspection-detail-actions record-actions master-details-management sr-product-modal-actions" aria-label="Sales return product actions">
   {actions}
  </div>
 ):null;

 const breakdownCard = (
  <div className="sr-product-breakdown-card" style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:'8px',padding:'14px 18px',display:'flex',flexDirection:'column',gap:'10px',marginTop:'14px'}}>
   <div style={{fontSize:'11px',textTransform:'uppercase',letterSpacing:'0.05em',fontWeight:700,color:'#475569'}}>Discounts &amp; Net Return Breakdown</div>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(130px, 1fr))',gap:'12px',alignItems:'baseline'}}>
    <div>
     <span style={{fontSize:'11px',color:'#64748b',display:'block',marginBottom:'2px'}}>Line Discount</span>
     <strong style={{fontSize:'13px',color:'#0f172a'}}>{returnMoney(posDiscount)}</strong>
    </div>
    <div>
     <span style={{fontSize:'11px',color:'#64748b',display:'block',marginBottom:'2px'}}>Overall Discount</span>
     <strong style={{fontSize:'13px',color:'#0f172a'}}>{returnMoney(invoiceDiscount)}</strong>
    </div>
    <div>
     <span style={{fontSize:'11px',color:'#64748b',display:'block',marginBottom:'2px'}}>Cash Discount</span>
     <strong style={{fontSize:'13px',color:'#0f172a'}}>{returnMoney(cashDiscount)}</strong>
    </div>
    <div>
     <span style={{fontSize:'11px',color:'#e11d48',display:'block',marginBottom:'2px'}}>Total Discount</span>
     <strong style={{fontSize:'13px',color:'#e11d48'}}>{totalDiscount > 0 ? `-${returnMoney(totalDiscount)}` : returnMoney(0)}</strong>
    </div>
    <div style={{borderLeft:'1px solid #cbd5e1',paddingLeft:'14px'}}>
     <span style={{fontSize:'11px',color:'#0284c7',display:'block',marginBottom:'2px'}}>Net Return Amount</span>
     <strong style={{fontSize:'16px',color:'#0284c7'}}>{returnMoney(returnAmount)}</strong>
    </div>
   </div>
   {state.condition === 'REJECTED' && (
    <div style={{fontSize:'12px',color:'#dc2626',fontWeight:500,marginTop:'2px'}}>
     * Rejected items do not generate invoice credit.
    </div>
   )}
  </div>
 );

 return (
  <>
   <RecordDetailsModal
    label="Sales return product details"
    title={item.productName || '—'}
    subtitle={`Sales Return · ${record.returnNumber || '—'}`}
    badge={badge}
    details={details}
    symbol={symbol}
    onClose={onClose}
    onPrint={onPrint}
    printTitle="Print Sales Return (A4)"
    className="sr-product-modal master-details-uniform"
    compact={false}
    allowDraftPrint
    actions={actionSection}
    footerActions={
     invoiceId ? (
      <button
       type="button"
       className="btn btn-glass erp-button sales-return-footer-invoice-btn"
       disabled={loadingInvoice}
       onClick={openInvoice}
       style={{display:'inline-flex',alignItems:'center',gap:'6px'}}
      >
       <FileText size={14}/> {loadingInvoice ? 'Loading…' : 'View Invoice'}
      </button>
     ) : null
    }
    beforeDetails={
     <>
      {lifecycle === 'CANCELLED' && (
       <div
        className="sales-return-cancelled-callout"
        style={{
         display: 'flex',
         alignItems: 'flex-start',
         gap: '10px',
         padding: '10px 14px',
         margin: '12px 24px 0',
         borderRadius: '8px',
         backgroundColor: '#fef2f2',
         border: '1px solid #fecaca',
         color: '#991b1b',
         fontSize: '13px',
        }}
       >
        <AlertTriangle size={18} style={{ color: '#dc2626', flexShrink: 0, marginTop: '2px' }} />
        <div>
         <span style={{ fontWeight: 700, color: '#991b1b', display: 'block', marginBottom: '2px' }}>Sales Return Cancelled</span>
         <span style={{ color: '#b91c1c', fontSize: '12px' }}>
          <strong>Reason: </strong>{extractCancellationReason(record) || record.cancelReason || record.reason || 'Cancelled'}
         </span>
        </div>
       </div>
      )}
      {invoiceError ? <div className="sales-return-invoice-error" role="alert" style={{margin:'12px 24px 0'}}>{invoiceError}</div> : null}
     </>
    }
   >
    {breakdownCard}
   </RecordDetailsModal>
   {invoice && createPortal(<InvoiceViewModal invoice={invoice} zIndex={1700} onClose={()=>setInvoice(null)}/>,document.body)}
  </>
 );
}
