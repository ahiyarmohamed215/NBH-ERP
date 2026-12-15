import {getReturnLifecycleStatus,getReturnCondition,getSettlementStatus,getSettlementLabel,returnConditionLabel,returnStatusLabel,canEditSalesReturn,conditionLabel} from '../utils/salesReturnStatus';
export {getReturnCondition,getSettlementStatus,getSettlementLabel,canEditSalesReturn} from '../utils/salesReturnStatus';
import StatusBadge from '../components/StatusBadge';
import SalesTableEmptyState from '../components/SalesTableEmptyState';
import React,{forwardRef,useCallback,useEffect,useImperativeHandle,useRef,useState} from 'react';
import {ClipboardCheck,Plus,X} from 'lucide-react';
import {salesReturnApi,salesApi,customerApi} from '../api/apiClient';
import {useToast} from '../context/ToastContext';
import {useAuth} from '../context/AuthContext';
import {hasPermission, canPerformAction} from '../utils/moduleAccess';
import { usePermissionGuard } from '../context/PermissionGuardContext';
import {useDataSync} from '../hooks/useDataSync';
import {usePurchasingStatusChange} from '../hooks/usePurchasingStatusChange';
import DeliveryDirectory from '../components/DeliveryDirectory';
import DateRangePicker,{matchesDateRange} from '../components/DateRangePicker';
import FilterSelect from '../components/FilterSelect';
import SalesReturnDetailsModal,{salesReturnDetails,salesReturnDetailsColumns} from '../components/SalesReturnDetailsModal';
import SalesReturnProductModal from '../components/SalesReturnProductModal';
import SalesReturnWorkspace from '../components/SalesReturnWorkspace';
import {returnMoney,combineReturnDocuments} from '../utils/salesReturnPlan';
import {printA4Report} from '../utils/printReport';
import '../views/DeliveryTheme.css';
import '../views/OnholdBillEditor.css';
import '../components/OnholdBillsTable.css';
import '../components/SalesReturnWorkspace.css';

const unwrap=response=>response.data?.data || response.data;
const escape=value=>String(value ?? '—').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const matchesStatus=(row,filter)=>!filter || filter==='ALL' || getSettlementStatus(row)===filter;
const getItemCondition=row=>{if(row._item?.conditionType){const c=String(row._item.conditionType).toUpperCase();return c==='RESTOCKABLE'||c==='APPROVED'?'GOOD_RETURN':c;}return getReturnCondition(row);};
const matchesCondition=(row,filter)=>!filter || filter==='ALL' || getItemCondition(row)===filter;
const sortNewestFirst=(a,b)=>{
 const idA=Number(a.id)||0;
 const idB=Number(b.id)||0;
 if(idA && idB && idA!==idB)return idB-idA;
 const dateA=a.createdAt||a.returnDate||'';
 const dateB=b.createdAt||b.returnDate||'';
 return String(dateB).localeCompare(String(dateA));
};


function ApplyReturnCredit({record,onClose,onApplied}) {
 const saveKey=useRef(null);
 const [invoices,setInvoices]=useState([]),[invoiceId,setInvoiceId]=useState(''),[amount,setAmount]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 useEffect(()=>{let active=true;salesApi.search({customerId:record.customerId}).then(response=>{const data=unwrap(response);if(active)setInvoices((Array.isArray(data)?data:data?.content || []).filter(invoice=>invoice.id!==record.invoiceId && invoice.customerId===record.customerId && ['COMPLETED','PARTIAL','PAID'].includes(invoice.status) && Number(invoice.balanceAmount)>0 && invoice.invoiceDate>=record.returnDate));}).catch(()=>{if(active)setError('Could not load customer invoices. Close and retry.');});return()=>{active=false;};},[record]);
 const invoice=invoices.find(invoice=>String(invoice.id)===String(invoiceId));
 const apply=async event=>{event.preventDefault();const value=Number(amount);if(!invoice || value<=0 || value>Number(record.availableCredit) || value>Number(invoice.balanceAmount)){setError('Choose an invoice and an amount within its balance and available credit.');return;}setBusy(true);setError('');try{await salesReturnApi.applyCredit(record.creditNoteId,{invoiceId:Number(invoiceId),amount:value},saveKey.current ||= crypto.randomUUID());onApplied();}catch(error){setError(error.response?.data?.message || 'Could not apply credit.');}finally{setBusy(false);}};
 return <div className="modal-backdrop sales-return-credit-backdrop"><form className="glass-modal sales-return-credit" role="dialog" aria-modal="true" aria-label="Apply sales return credit" onSubmit={apply}>
  <h2>Apply Return Credit</h2><p>Available: {returnMoney(record.availableCredit)}</p>
  <label>Customer invoice *<FilterSelect variant="field" aria-label="Invoice for return credit" value={invoiceId} disabled={busy} onChange={event=>{setInvoiceId(event.target.value);saveKey.current=null;const row=invoices.find(invoice=>String(invoice.id)===event.target.value);setAmount(row?Math.min(Number(row.balanceAmount),Number(record.availableCredit)).toFixed(2):'');}}><option value="">Select next invoice</option>{invoices.map(invoice=><option value={invoice.id} key={invoice.id}>{invoice.invoiceNumber} · {returnMoney(invoice.balanceAmount)}</option>)}</FilterSelect></label>
  {!invoices.length && <p>No later invoice with an unpaid balance is available. The credit stays available for a future invoice.</p>}
  <label>Amount *<input className="erp-field" inputMode="decimal" aria-label="Return credit amount" value={amount} disabled={busy} onChange={event=>{if(/^\d*(?:\.\d{0,2})?$/.test(event.target.value)){setAmount(event.target.value);saveKey.current=null;}}}/></label>
  {error && <p role="alert" className="sales-return-error">{error}</p>}
  <footer><button type="button" className="erp-button" disabled={busy} onClick={onClose}>Cancel</button><button className="erp-button erp-button-primary" disabled={busy || !invoice}>{busy?'Applying...':'Apply Credit'}</button></footer>
 </form></div>;
}

function DeliveryReturnReviewModal({draft,onSaved,onClose}) {
 const dialog=useRef(null);
 useEffect(()=>{
  const node=dialog.current;
  node.showModal?.();
  return ()=>{ try{ node.close?.(); }catch{} };
 },[]);
 return (
  <dialog ref={dialog} className="trip-entry-dialog trip-return-dialog sales-return-review-dialog" aria-label="Review sales return"
   onCancel={event=>{event.preventDefault();event.stopPropagation();onClose();}}>
   <SalesReturnWorkspace
    initialDeliveryId={draft.deliveryId}
    initialTripInvoiceId={draft.invoiceId}
    initialCustomerId={draft.customerId}
    deliveryCustomerName={draft.customerName || `Customer #${draft.customerId}`}
    initialDraft={draft}
    reviewMode
    portalTarget={dialog}
    onSaved={onSaved}
    onClose={onClose}
   />
  </dialog>
 );
}

export default forwardRef(function SalesReturnsPage({embedded=false,onWorkspaceChange},ref) {
 const {addToast}=useToast(),{user}=useAuth(),{guardAction}=usePermissionGuard();
 const {requestStatusChange,statusChangeDialog}=usePurchasingStatusChange();
 const canCreate=canPerformAction(user,'sales-returns','create');
 const canEditReturn=canPerformAction(user,'sales-returns','edit');
 const canDeleteReturn=canPerformAction(user,'sales-returns','delete');
 const canApply=hasPermission(user,'PAYMENT_CREATE');
 const [returns,setReturns]=useState([]),[reviewDrafts,setReviewDrafts]=useState([]),[loading,setLoading]=useState(false),[error,setError]=useState(''),[query,setQuery]=useState(''),[statusFilter,setStatusFilter]=useState('ALL'),[conditionFilter,setConditionFilter]=useState('ALL'),[from,setFrom]=useState(''),[to,setTo]=useState(''),[editor,setEditor]=useState(false),[showReviewQueue,setShowReviewQueue]=useState(false),[reviewQuery,setReviewQuery]=useState(''),[reviewFrom,setReviewFrom]=useState(''),[reviewTo,setReviewTo]=useState(''),[reviewLoading,setReviewLoading]=useState(false),[reviewingDraft,setReviewingDraft]=useState(null),[viewing,setViewing]=useState(null),[viewingProduct,setViewingProduct]=useState(null),[credit,setCredit]=useState(null),[customersMap,setCustomersMap]=useState({});
 const loadReviewDrafts=useCallback(async()=>{try{const response=await salesReturnApi.deliveryDrafts();const data=unwrap(response);setReviewDrafts(Array.isArray(data)?data:[]);}catch{}},[]);
 const load=useCallback(async()=>{setLoading(true);setError('');try{const [retRes,draftsRes]=await Promise.all([salesReturnApi.search({size:100,sort:'id,desc'}),salesReturnApi.deliveryDrafts().catch(()=>({data:[]}))]);const data=unwrap(retRes);const list=Array.isArray(data)?data:data?.content || [];setReturns(list.slice().sort(sortNewestFirst));const draftList=unwrap(draftsRes);setReviewDrafts(Array.isArray(draftList)?draftList:[]);}catch(error){setError(error.response?.data?.message || 'Could not load sales returns. Refresh to retry.');}finally{setLoading(false);}},[]);
 useEffect(()=>{load();},[load]);useDataSync(load,['erp:sales_updated','erp:delivery_updated'],[],['sales','returns','payments','delivery']);
 useEffect(()=>{let active=true;customerApi.getAll().then(res=>{const list=unwrap(res);if(active && Array.isArray(list)){const map={};for(const c of list){map[c.id]=c;}setCustomersMap(map);}}).catch(()=>{});return()=>{active=false;};},[]);
 const getCustomerAddress=useCallback(row=>row.customerAddress || (row.customerId?customersMap[row.customerId]?.address:'') || '',[customersMap]);
 useEffect(()=>{onWorkspaceChange?.(Boolean(editor || showReviewQueue));return()=>onWorkspaceChange?.(false);},[editor,showReviewQueue,onWorkspaceChange]);
 useImperativeHandle(ref,()=>({openCreate:()=>{if(canCreate)setEditor(true);}}),[canCreate]);
 const fetchDetails=async row=>{const detail=unwrap(await salesReturnApi.getById(row.id));return detail.documents?.length?detail:combineReturnDocuments(detail.batchReference?unwrap(await salesReturnApi.getBatch(detail.batchReference)):[detail]);};
 const handleCancelReturn = (record) => {
  if (!record) return;
  if (!guardAction(canDeleteReturn, { action: 'cancel or delete sales returns', moduleName: 'Sales Returns', permission: 'SALES_RETURN_DELETE' })) return;
  const isDraft = record.status === 'DRAFT' || getReturnLifecycleStatus(record) === 'DRAFT';
  requestStatusChange({
   type: 'Return',
   number: record.returnNumber,
   title: `Cancel Sales Return #${record.returnNumber}`,
   confirmLabel: isDraft ? 'Cancel Draft' : 'Cancel Return',
   closeLabel: 'Keep Return',
   current: getSettlementStatus(record) || record.status,
   target: 'CANCELLED',
   zIndex: 2000,
   reasonPlaceholder: 'Explain why this sales return is being cancelled (e.g. returned in error, duplicate entry)...',
   description: isDraft
    ? `Cancel draft ${record.returnNumber}? This draft will be marked as cancelled.`
    : `Are you sure you want to cancel return ${record.returnNumber}? Restocked items will be removed from inventory. Applied credit will be reversed, and customer balances and sales progress recalculated.`,
   onConfirm: async (reason) => {
    await salesReturnApi.cancel(record.id, reason);
    addToast(`Sales return ${record.returnNumber} has been cancelled`, 'success');
    setViewing(null);
    setViewingProduct(null);
    await load();
   },
  });
 };
 const handleEditReturn = async (row,productId) => {
  if (!guardAction(canEditReturn, { action: 'edit sales returns', moduleName: 'Sales Returns', permission: 'SALES_RETURN_EDIT' })) return;
  if (!canEditSalesReturn(row)) {
   addToast('This sales return cannot be edited.', 'error');
   return;
  }
  try {
   const detail = await fetchDetails(row);
   if(!canEditSalesReturn(detail)){setViewing(current=>current?.id===detail.id?detail:current);addToast('This sales return can no longer be edited because its credit or delivery has been processed.','error');load();return;}
   setViewing(null);
   setEditor({
    mode: 'edit',
    customerId: detail.customerId,
    deliveryId: detail.deliveryId,
    record: detail,
    productId
   });
  } catch (err) {
   addToast(err.response?.data?.message || 'Could not load sales return for editing.', 'error');
  }
 };

 const inspect=async row=>{try{setViewing(await fetchDetails(row));}catch(error){addToast(error.response?.data?.message || 'Could not open sales return.','error');}};
 const inspectProduct=async row=>{const orig=row._item?filtered.find(r=>String(r.id)===String(row.id).split('-')[0])||row:row;try{const detail=await fetchDetails(orig);const item=row._item?(detail.items?.find(it=>(it.id!=null && row._item.id!=null && it.id===row._item.id) || (it.productId===row._item.productId && it.conditionType===row._item.conditionType)) || row._item):(detail.items?.[0] || null);if(item){setViewingProduct({record:detail,item});}else{setViewing(detail);}}catch{if(row._item || orig.items?.[0]){setViewingProduct({record:orig,item:row._item || orig.items?.[0]});}else{inspect(orig);}}};
 const print=record=>{
  const columns=salesReturnDetailsColumns(record);
  printA4Report({title:`Sales Return ${escape(record.returnNumber)}`,metaItems:[{label:'Status',value:getReturnLifecycleStatus(record)==='CREATED'?'Created':getSettlementLabel(getReturnLifecycleStatus(record))},...salesReturnDetails(record).map(detail=>({...detail,value:escape(detail.value)}))],columns:columns.map((column,index)=>({header:column.label,accessor:String(index),align:column.numeric?'right':'left'})),data:(record.items || []).map(line=>Object.fromEntries(columns.map((column,index)=>[String(index),escape(column.value(line))])))});
 };

 
 const openReviewDraft=async row=>{
  if(reviewLoading)return;
  setReviewLoading(true);
  try{
   const response=await salesReturnApi.getDeliveryDraft(row.deliveryId,row.customerId);
   const draft=unwrap(response);
   if(!draft || !draft.lines?.length){
    addToast('This sales return has already been processed.','info');
    await loadReviewDrafts();
    return;
   }
   setReviewingDraft(draft);
  }catch(err){
   addToast(err.response?.data?.message || 'Could not load sales return for review.','error');
  }finally{
   setReviewLoading(false);
  }
 };

 const sorted=[...returns].sort(sortNewestFirst);
 const filtered=sorted.filter(row=>matchesStatus(row,statusFilter) && matchesDateRange(row.returnDate,from,to) && `${row.returnNumber} ${row.customerName} ${row.customerCode} ${getCustomerAddress(row)} ${row.invoiceNumber} ${row.creditNoteNumber || ''} ${row.deliveryNumber || ''} ${row.rejectedDeliveryNumber || ''}`.toLowerCase().includes(query.toLowerCase()));
 const rows=filtered.flatMap(row=>{const items=(row.items || []);if(!items.length)return [row];return items.map((item,index)=>({...row,_item:item,id:items.length===1?row.id:`${row.id}-${index}`}));}).filter(row=>matchesCondition(row,conditionFilter));
 const reviewDateOf=row=>row.reviewDate || (row.updatedAt?String(row.updatedAt).slice(0,10):'');
 const reviewRows=reviewDrafts.filter(row=>matchesDateRange(reviewDateOf(row),reviewFrom,reviewTo) && `${row.deliveryNumber || ''} ${row.invoiceNumber || ''} ${row.customerName || ''} ${row.customerAddress || getCustomerAddress(row)}`.toLowerCase().includes(reviewQuery.trim().toLowerCase()));

 if(editor)return <SalesReturnWorkspace initialCustomerId={editor.customerId} initialDeliveryId={editor.deliveryId} initialReturn={editor.record} initialEditProductId={editor.productId} onDraftSaved={draft=>{setEditor(false);if(draft?.id){setReturns(prev=>{const remaining=prev.filter(r=>r.id!==draft.id);return [draft,...remaining].sort(sortNewestFirst);});}load();addToast('Sales return draft saved.','success');}} onClose={()=>setEditor(false)} onSaved={created=>{setEditor(false);if(Array.isArray(created) && created.length>0){setReturns(prev=>{const existingIds=new Set(created.map(c=>c.id));const remaining=prev.filter(r=>!existingIds.has(r.id));return [...created,...remaining].sort(sortNewestFirst);});}load();const count=new Set((created || []).map(record=>record.batchReference || record.id)).size;addToast(editor.record && editor.record.status!=='DRAFT'?`Sales return ${editor.record.returnNumber} updated. Balances updated.`:`${count} sales return${count===1?'':'s'} created.`,'success');}}/>;
 if(showReviewQueue)return <div className="grn-page onhold-editor onhold-warehouse-queue sales-return-review-queue" aria-labelledby="sales-return-review-title">
  <header className="onhold-review-header">
   <div className="onhold-review-heading">
    <span className="onhold-review-symbol"><ClipboardCheck size={20}/></span>
    <div>
     <h1 className="erp-dialog-title" id="sales-return-review-title">Sales Return Review</h1>
     <p>Sales returns added during deliveries. Click a row to review items and create the sales return.</p>
    </div>
   </div>
   <button type="button" className="onhold-review-close" aria-label="Close sales return review" disabled={reviewLoading} onClick={()=>setShowReviewQueue(false)}><X size={18}/></button>
  </header>
  <div className="grn-form-body onhold-review-body">
   <DeliveryDirectory
    className="sales-return-directory sales-return-review-directory"
    title="Sales Return Review"
    rows={reviewRows}
    query={reviewQuery}
    onQuery={setReviewQuery}
    loading={loading || reviewLoading}
    onRefresh={load}
    onView={openReviewDraft}
    emptyState={<SalesTableEmptyState colSpan={7} title={reviewDrafts.length?'No Review Items Match Your Filters':'No Sales Returns Awaiting Review'} description={reviewDrafts.length?'Try adjusting the search or date range.':'Sales returns sent from deliveries will appear here for review.'}/>}
    filters={<DateRangePicker documentType="Sales Return Review" placeholder="Date Range" from={reviewFrom} to={reviewTo} onChange={(start,end)=>{setReviewFrom(start);setReviewTo(end);}}/>}
    columns={[
     {label:'Delivery number',code:true,value:row=>row.deliveryNumber || '—'},
     {label:'Invoice number',code:true,value:row=>row.invoiceNumber || '—'},
     {label:'Customer name',className:'onhold-customer-name',render:row=>{
       const address=row.customerAddress || getCustomerAddress(row);
       return <>
        <span>{row.customerName || '—'}</span>
        {address ? <small className="onhold-customer-address">{address}</small> : null}
       </>;
     }},
     {label:'Date',value:row=>reviewDateOf(row) || '—'},
     {label:'Items',numeric:true,value:row=>`${row.lineCount || 0} ${Number(row.lineCount)===1?'item':'items'}`},
     {label:'Status',render:()=><StatusBadge status="PENDING" label="Pending Review"/>},
    ]}
   />
  </div>
  {reviewingDraft && <DeliveryReturnReviewModal draft={reviewingDraft} onClose={()=>setReviewingDraft(null)} onSaved={created=>{
   const processed=reviewingDraft;
   setReviewingDraft(null);
   if(processed){
    setReviewDrafts(prev=>prev.filter(d=>!(d.deliveryId===processed.deliveryId && d.customerId===processed.customerId)));
   }
   if(Array.isArray(created) && created.length>0){
    setReturns(prev=>{const existingIds=new Set(created.map(c=>c.id));const remaining=prev.filter(r=>!existingIds.has(r.id));return [...created,...remaining].sort(sortNewestFirst);});
   }
   window.dispatchEvent(new Event('erp:sales_updated'));
   window.dispatchEvent(new Event('erp:delivery_updated'));
   load();
   const count=new Set((created || []).map(record=>record.batchReference || record.id)).size || 1;
   addToast(`${count} sales return${count===1?'':'s'} created.`,'success');
  }}/>}
 </div>;
 return <div className="sales-returns-page" data-embedded={embedded}>
  {!embedded && <header className="erp-page-header"><div><h1 className="erp-page-title">Sales Returns</h1><p className="erp-page-description">Return invoiced products and manage customer credit.</p></div></header>}
  {error && <p role="alert" className="sales-return-error">{error}</p>}
  <DeliveryDirectory className="sales-return-directory" title="Sales Returns" rows={rows} query={query} onQuery={setQuery} loading={loading} onRefresh={load} canEdit={row =>{const orig=row._item?filtered.find(r=>String(r.id)===String(row.id).split('-')[0])||row:row;return canEditSalesReturn(orig);}} onEdit={row=>{const orig=row._item?filtered.find(r=>String(r.id)===String(row.id).split('-')[0])||row:row;handleEditReturn(orig,row._item?.productId);}} onView={inspectProduct} onPrint={async row=>{const orig=row._item?filtered.find(r=>String(r.id)===String(row.id).split('-')[0])||row:row;try{print(await fetchDetails(orig));}catch{addToast('Could not load sales return for printing.','error');}}}
   emptyState={<SalesTableEmptyState colSpan={8} title={returns.length?'No Sales Returns Match Your Filters':'No Sales Returns Found'} description={returns.length?'Try a different search or clear the filters to see more sales returns.':'Click + New Sales Return to return products from a customer invoice.'}/>}
   toolbarActions={<>
    <button type="button" className={`erp-button erp-button-primary sales-return-create${!canCreate ? ' erp-action-restricted' : ''}`} aria-disabled={!canCreate || undefined} onClick={()=>guardAction(canCreate,{action:'create a new sales return',moduleName:'Sales Returns',permission:'SALES_RETURN_CREATE'},()=>setEditor(true))}><Plus size={15}/>New Sales Return</button>
    <button type="button" className={`erp-button onhold-warehouse-review-button sales-return-review-button${!(canCreate || canEditReturn) ? ' erp-action-restricted' : ''}`} aria-disabled={!(canCreate || canEditReturn) || undefined} title="Review Sales Returns Sent From Deliveries" onClick={()=>guardAction(canCreate || canEditReturn,{action:'review delivery sales returns',moduleName:'Sales Returns',permission:'SALES_RETURN_EDIT'},()=>setShowReviewQueue(true))}><ClipboardCheck size={15}/>Sales Return Review{reviewDrafts.length>0?` (${reviewDrafts.length})`:''}</button>
   </>}
   filters={<><DateRangePicker documentType="Sales Return" placeholder="Date Range" from={from} to={to} onChange={(from,to)=>{setFrom(from);setTo(to);}}/><FilterSelect searchable={false} aria-label="Sales return status" title="Filter by status" value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}><option value="ALL">All Statuses</option><option value="CREDIT_AVAILABLE">Credit Available</option><option value="DEDUCTED_IN_INVOICE">Deducted in Invoice</option><option value="NOT_ADDED_TO_DELIVERY">Not Added to Delivery</option><option value="ADDED_TO_DELIVERY">Added to Delivery</option><option value="RETURNED_TO_CUSTOMER">Returned to Customer</option><option value="DRAFT">Draft</option><option value="CANCELLED">Cancelled</option></FilterSelect><FilterSelect searchable={false} aria-label="Sales return condition" title="Filter by condition" value={conditionFilter} onChange={event=>setConditionFilter(event.target.value)}><option value="ALL">All Conditions</option><option value="GOOD_RETURN">Good Return</option><option value="DAMAGED">Damaged</option><option value="REJECTED">Rejected</option></FilterSelect></>}
   columns={[
    {label:'Return number',code:true,value:row=>row.returnNumber},
    {label:'Customer',className:'onhold-customer-name',render:row=>{
      const address=getCustomerAddress(row);
      return <>
       <span>{row.customerName || '—'}</span>
       {address ? <small className="onhold-customer-address">{address}</small> : null}
      </>;
    }},
    {label:'Product',value:row=>row._item?row._item.productName:(row.items||[]).map(item=>item.productName).filter((v,i,a)=>a.indexOf(v)===i).join(' / ')},
    {label:'Return amount',numeric:true,value:row=>row._item?returnMoney(row._item.totalAmount):returnMoney(row.totalAmount)},
    {label:'Date',value:row=>row.returnDate},
    {label:'Condition',render:row=>{if(row._item){const c=row._item.conditionType==='RESTOCKABLE'?'GOOD_RETURN':row._item.conditionType;return c?<StatusBadge status={c} label={conditionLabel(c)}/>:'—';}return getReturnCondition(row)?<StatusBadge status={getReturnCondition(row)} label={returnConditionLabel(row)}/>:'—';}},
    {label:'Status',render:row=><StatusBadge status={getSettlementStatus(row)} label={returnStatusLabel(row)}/>}

   ]}/>
  {viewingProduct && <SalesReturnProductModal record={viewingProduct.record} item={viewingProduct.item} canManage={true} onClose={()=>setViewingProduct(null)} onPrint={()=>print(viewingProduct.record)} onEdit={item=>{const rec=viewingProduct.record;setViewingProduct(null);handleEditReturn(rec,item.productId);}} onCancel={()=>handleCancelReturn(viewingProduct.record)}/>}
  {viewing && <SalesReturnDetailsModal record={viewing} canManage={true} canApply={canApply} onClose={()=>setViewing(null)} onPrint={()=>print(viewing)} onEdit={()=>handleEditReturn(viewing)} onEditProduct={item=>handleEditReturn(viewing,item.productId)} onCancel={()=>handleCancelReturn(viewing)} onApplyCredit={setCredit}/>}
  {credit && <ApplyReturnCredit record={credit} onClose={()=>setCredit(null)} onApplied={()=>{setCredit(null);setViewing(null);setViewingProduct(null);load();addToast('Return credit applied to invoice.','success');}}/>}
  {statusChangeDialog}
 </div>;
});
