import React,{useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import InvoiceViewModal from './InvoiceViewModal';
import {customerApi,deliveryApi,salesApi,salesReturnApi} from '../api/apiClient';
import {RotateCcw,X,Plus,Trash2,Search,FileText,Edit2,Package} from 'lucide-react';
import CustomerSearch from './CustomerSearch';
import FilterSelect from './FilterSelect';
import StatusBadge from './StatusBadge';
import {conditionLabel} from '../utils/salesReturnStatus';
import './StatusBadge.css';
import {allocateReturn,returnMoney} from '../utils/salesReturnPlan';
import {numberError} from '../utils/purchasingValidation';
import {RemovalDialog} from '../hooks/usePurchaseItemRemoval';

const combineReasons = list => {
 const map = new Map();
 for (const item of list || []) {
  if (item && item.name && !map.has(item.name.toLowerCase())) {
   map.set(item.name.toLowerCase(), item);
  }
 }
 return Array.from(map.values());
};

const unwrap=response=>response.data?.data || response.data;
function ReturnNotice({children,kind='error',onRetry,disabled=false,retryLabel='Retry',label}){
 const badgeClass=kind==='success'?'erp-status-badge erp-status-active':kind==='status'?'erp-status-badge erp-status-in_transit':'erp-status-badge erp-status-inactive';
 const ariaRole=kind==='error'?'alert':'status';
 const displayBadge = Boolean(label && label !== 'Action Required');
 return <div className="sales-return-notice" data-kind={kind} role={ariaRole}>
   {displayBadge && <span className={badgeClass}>{label}</span>}
   <span className="sales-return-notice-message">{children}</span>
   {onRetry && <button type="button" className="erp-button sales-return-notice-retry sales-return-retry-btn" disabled={disabled} onClick={onRetry}>{retryLabel}</button>}
 </div>;
}
function AddReturnReason({onSave,onClose,busy,error}){
 const [name,setName]=useState(''),[localError,setLocalError]=useState('');
 const submit=async event=>{if(event?.preventDefault)event.preventDefault();const trimmed=name.trim();if(!trimmed){setLocalError('Enter a reason name');return;}if(trimmed.length>120){setLocalError('Maximum 120 characters allowed');return;}setLocalError('');await onSave(trimmed);};
 return <div className="modal-backdrop purchasing-no-shadows sales-return-reason-backdrop" role="presentation" onClick={e=>{if(!busy && e.target===e.currentTarget)onClose();}}>
   <div className="erp-dialog sales-return-reason-dialog" role="dialog" aria-modal="true" aria-labelledby="add-reason-dialog-title" onClick={e=>e.stopPropagation()}>
     <div className="erp-dialog-header">
       <div className="sales-return-reason-dialog-heading">
         <h3 id="add-reason-dialog-title" className="erp-dialog-title">Add Return Reason</h3>
         <p className="sales-return-reason-dialog-subtitle">Enter a new return reason to add to the reason dropdown.</p>
       </div>
       <button type="button" className="purchase-inspection-close sales-return-reason-close" aria-label="Close dialog" disabled={busy} onClick={onClose}><X size={16}/></button>
     </div>
     <div className="sales-return-reason-form">
       <label htmlFor="new-return-reason-input" className="sales-return-reason-input-label">Reason Name *</label>
       <input id="new-return-reason-input" className="erp-field" aria-label="New return reason" maxLength={120} value={name} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();submit(e);}if(e.key==='Escape'){e.preventDefault();onClose();}}} onChange={event=>{setName(event.target.value);setLocalError('');}} placeholder="e.g. Expired stock" autoFocus disabled={busy}/>
       {(localError || error) && <small className="sales-return-error" role="alert">{localError || error}</small>}
       <div className="sales-return-dialog-actions">
         <button type="button" className="erp-button allocation-secondary" disabled={busy} onClick={onClose}>Cancel</button>
         <button type="button" className="erp-button allocation-primary erp-button-primary" disabled={busy} onClick={submit}>{busy?'Saving…':'Save Reason'}</button>
       </div>
     </div>
   </div>
 </div>;
}
function ReturnProductDetailsModal({viewItem, onClose, onOpenInvoice, lineDiscount, returnMoney}){
  const {item, line} = viewItem;
  const hasInvoice = Boolean(line.invoiceItemId || (line.invoiceNumber && line.invoiceNumber !== 'No invoice' && line.invoiceNumber !== 'Invoice quantity unavailable'));
  const invoiceNumber = (line.invoiceItemId || (line.invoiceNumber && line.invoiceNumber !== 'No invoice')) ? line.invoiceNumber : 'No invoice';
  const conditionStatus = item.conditionType === 'DAMAGED' ? 'DAMAGED' : item.conditionType === 'REJECTED' ? 'REJECTED' : 'GOOD_RETURN';
  const conditionTxt = conditionStatus === 'DAMAGED' ? 'Damaged' : conditionStatus === 'REJECTED' ? 'Rejected' : 'Good Return';

  const unitPrice = Number(line.unitPrice || 0);
  const returnQty = Number(line.returnQuantity || 0);
  const grossAmount = unitPrice * returnQty;
  const posDiscount = Number(line.posDiscount || 0);
  const invoiceDiscount = Number(line.invoiceDiscount || 0);
  const cashDiscount = Number(line.cashDiscount || 0);
  const totalDiscount = Number(lineDiscount ? lineDiscount(line) : (posDiscount + invoiceDiscount + cashDiscount));
  const returnAmount = Number(line.returnAmount != null ? line.returnAmount : Math.max(0, grossAmount - totalDiscount));

  const soldQty = line.soldQuantity != null ? line.soldQuantity : '—';
  const availableQty = line.availableQuantity != null ? line.availableQuantity : (line.soldQuantity ?? '—');
  const invoiceDate = line.invoiceDate || '—';

  return (
    <div className="modal-backdrop purchasing-no-shadows master-details-backdrop sales-return-details-backdrop" role="presentation" onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
      <div className="glass-modal purchase-inspection master-details-modal record-details-compact sales-return-details-dialog" role="dialog" aria-modal="true" aria-label="Return product details" onClick={e=>e.stopPropagation()}>
        <header className="purchase-inspection-header">
          <div className="purchase-inspection-header-main" style={{display:'flex',alignItems:'flex-start',gap:'12px',width:'100%',justifyContent:'space-between'}}>
            <div className="purchase-inspection-title" style={{display:'flex',alignItems:'flex-start',gap:'12px'}}>
              <div className="grn-inspection-symbol" style={{background:'#f0f9ff',color:'#0284c7',borderRadius:'8px',width:'40px',height:'40px',display:'flex',alignItems:'center',justifyContent:'center',flexShrink:0,marginTop:'2px'}}>
                <Package size={22} strokeWidth={1.8}/>
              </div>
              <div>
                <span className="purchase-inspection-caption" style={{fontSize:'11px',textTransform:'uppercase',letterSpacing:'0.05em',color:'#64748b',fontWeight:600}}>Sales Return · Product Inspection</span>
                <div className="master-details-heading" style={{display:'flex',alignItems:'center',gap:'10px',marginTop:'2px',flexWrap:'wrap'}}>
                  <h2 className="erp-dialog-title" style={{margin:0,fontSize:'18px',color:'#0f172a',fontWeight:700}}>{item.productName}</h2>
                  <StatusBadge status={conditionStatus} label={conditionTxt}/>
                </div>
                <div className="master-details-meta" style={{margin:'4px 0 0',fontSize:'12px',color:'#64748b'}}>
                  <span>Product Code / SKU: <strong style={{color:'#0f172a'}}>{item.productSku || item.productId || '—'}</strong></span>
                  {hasInvoice && invoiceNumber && invoiceNumber !== 'No invoice' && (
                    <span style={{marginLeft:'12px'}}>Invoice: <strong style={{color:'#0f172a'}}>{invoiceNumber}</strong></span>
                  )}
                </div>
              </div>
            </div>
            <button type="button" className="purchase-inspection-close master-details-close" aria-label="Close return product details" onClick={onClose}><X size={18}/></button>
          </div>
        </header>

        <div className="master-details-body" style={{padding:'20px 24px',overflowY:'auto',display:'flex',flexDirection:'column',gap:'18px'}}>
          <dl className="purchase-inspection-details master-details-grid" style={{gridTemplateColumns:'repeat(3, minmax(0, 1fr))',gap:'14px 20px',margin:0,padding:0,background:'transparent',border:'none'}}>
            <div>
              <dt style={{fontSize:'12px',color:'#64748b',marginBottom:'4px'}}>Product Name</dt>
              <dd style={{fontSize:'13px',fontWeight:600,color:'#0f172a',margin:0}}>{item.productName}</dd>
            </div>
            <div>
              <dt style={{fontSize:'12px',color:'#64748b',marginBottom:'4px'}}>Product Code / SKU</dt>
              <dd style={{fontSize:'13px',fontWeight:600,color:'#0f172a',margin:0}}>{item.productSku || item.productId || '—'}</dd>
            </div>
            <div>
              <dt style={{fontSize:'12px',color:'#64748b',marginBottom:'4px'}}>Condition</dt>
              <dd style={{margin:0}}><StatusBadge status={conditionStatus} label={conditionTxt}/></dd>
            </div>
            <div>
              <dt style={{fontSize:'12px',color:'#64748b',marginBottom:'4px'}}>Reason</dt>
              <dd style={{fontSize:'13px',fontWeight:600,color:'#0f172a',margin:0}}>{item.reason || '—'}</dd>
            </div>
            <div>
              <dt style={{fontSize:'12px',color:'#64748b',marginBottom:'4px'}}>Return Quantity</dt>
              <dd style={{fontSize:'14px',fontWeight:700,color:'#0284c7',margin:0}}>{returnQty}</dd>
            </div>
            <div>
              <dt style={{fontSize:'12px',color:'#64748b',marginBottom:'4px'}}>Unit Price</dt>
              <dd style={{fontSize:'13px',fontWeight:600,color:'#0f172a',margin:0}}>{returnMoney(unitPrice)}</dd>
            </div>
            <div>
              <dt style={{fontSize:'12px',color:'#64748b',marginBottom:'4px'}}>Gross Amount</dt>
              <dd style={{fontSize:'13px',fontWeight:600,color:'#0f172a',margin:0}}>{returnMoney(grossAmount)}</dd>
            </div>
            <div>
              <dt style={{fontSize:'12px',color:'#64748b',marginBottom:'4px'}}>Invoice Date</dt>
              <dd style={{fontSize:'13px',color:'#334155',margin:0}}>{invoiceDate}</dd>
            </div>
            <div>
              <dt style={{fontSize:'12px',color:'#64748b',marginBottom:'4px'}}>Invoice Sold Qty</dt>
              <dd style={{fontSize:'13px',fontWeight:600,color:'#334155',margin:0}}>{soldQty}</dd>
            </div>
            <div>
              <dt style={{fontSize:'12px',color:'#64748b',marginBottom:'4px'}}>Qty Available in Invoice</dt>
              <dd style={{fontSize:'13px',fontWeight:600,color:'#16a34a',margin:0}}>{availableQty}</dd>
            </div>
          </dl>

          <div style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:'8px',padding:'14px 18px',display:'flex',flexDirection:'column',gap:'10px'}}>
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
                <strong style={{fontSize:'13px',color:'#e11d48'}}>-{returnMoney(totalDiscount)}</strong>
              </div>
              <div style={{borderLeft:'1px solid #cbd5e1',paddingLeft:'14px'}}>
                <span style={{fontSize:'11px',color:'#0284c7',display:'block',marginBottom:'2px'}}>Net Return Amount</span>
                <strong style={{fontSize:'16px',color:'#0284c7'}}>{returnMoney(returnAmount)}</strong>
              </div>
            </div>
          </div>
        </div>

        <footer className="master-details-footer" style={{display:'flex',justifyContent:'flex-end',gap:'10px',padding:'14px 24px',borderTop:'1px solid #e2e8f0',background:'#fff'}}>
          {hasInvoice && line.invoiceId && (
            <button
              type="button"
              className="btn btn-primary erp-button erp-button-primary master-details-print-btn"
              onClick={() => onOpenInvoice(line)}
              style={{display:'inline-flex',alignItems:'center',gap:'6px'}}
            >
              <FileText size={14}/> View Invoice
            </button>
          )}
          <button type="button" className="btn btn-glass erp-button" onClick={onClose}>Close</button>
        </footer>
      </div>
    </div>
  );
}

export default function SalesReturnWorkspace({onClose,onSaved,onDraftSaved,initialCustomerId,initialDeliveryId,initialTripInvoiceId,deliveryCustomerName,initialDraft=null,reviewMode=false,portalTarget,initialReturn,initialEditProductId}){
 const onTrip = Boolean(initialDeliveryId && initialCustomerId && (initialTripInvoiceId || reviewMode));
 const isEditing = Boolean(initialReturn?.id);
 const isDraft = initialReturn?.status==='DRAFT';
 const [viewOnly,setViewOnly]=useState(()=>Boolean(onTrip && !reviewMode && initialDraft?.lines?.length>0));
 const [customers,setCustomers]=useState([]),[customerId,setCustomerId]=useState(initialCustomerId?String(initialCustomerId):'');
 const createKey=useRef(null);
 const initialProductOpened=useRef(false);
 const [removeItem,setRemoveItem]=useState(null),[viewItem,setViewItem]=useState(null),[viewInvoice,setViewInvoice]=useState(null);
 const [query,setQuery]=useState(''),[sources,setSources]=useState([]),[catalogProducts,setCatalogProducts]=useState([]),[selected,setSelected]=useState(null),[quantity,setQuantity]=useState(''),[condition,setCondition]=useState('RESTOCKABLE'),[items,setItems]=useState([]);
 const [reason,setReason]=useState(''),[reasons,setReasons]=useState([]),[reasonsLoading,setReasonsLoading]=useState(true),[reasonLoadError,setReasonLoadError]=useState(''),[reasonRetry,setReasonRetry]=useState(0);
 const [showReason,setShowReason]=useState(false),[reasonSaving,setReasonSaving]=useState(false),[reasonSaveError,setReasonSaveError]=useState('');
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState(''),[required,setRequired]=useState(false),[entryHint,setEntryHint]=useState(''),[retry,setRetry]=useState(0);
 const [editingProductId,setEditingProductId]=useState(null);
 const searchRef=useRef(null);
 const [productOpen,setProductOpen]=useState(false),[sourceLoadError,setSourceLoadError]=useState('');

 useEffect(()=>{
  if(onTrip)return;
  let active=true;
  customerApi.getAll().then(response=>{
   const data=unwrap(response);
   if(active)setCustomers(Array.isArray(data)?data:data?.content || []);
  }).catch(()=>{
   if(active)setError('Unable to load customers. Close and reopen to retry.');
  });
  return()=>{active=false;};
 },[onTrip]);

 useEffect(()=>{
  let active=true;
  setReasonsLoading(true);
  setReasonLoadError('');
  salesReturnApi.getReasons().then(response=>{
   const rows=unwrap(response);
   if(active)setReasons(previous=>combineReasons([...previous,...(Array.isArray(rows)?rows:[])]));
  }).catch(()=>{
   if(active)setReasonLoadError('Unable to load saved reasons.');
  }).finally(()=>{
   if(active)setReasonsLoading(false);
  });
  return()=>{active=false;};
 },[reasonRetry]);

 useEffect(()=>{
  let active=true;
  setSources([]);setSelected(null);setSourceLoadError('');
  if(!isEditing)setItems([]);
  if(!customerId){setLoading(false);return;}
  setLoading(true);
  salesReturnApi.eligibleLines({customerId,deliveryId:onTrip?initialDeliveryId:undefined,draftId:(isDraft && initialReturn?.id)?initialReturn.id:undefined}).then(response=>{
    if(!active)return;
    const eligibleStatuses=new Set(['DELIVERED','PICKUP','OUT_FOR_DELIVERY','IN_TRANSIT']);
    let lines=(unwrap(response) || []).filter(line=>{
     if(line.productStatus && String(line.productStatus).toUpperCase()==='DRAFT')return false;
     const ds=String(line.deliveryStatus || '').toUpperCase();
     const dt=String(line.deliveryType || '').toUpperCase();
     if(!ds)return !dt || dt==='PICKUP';
     return eligibleStatuses.has(ds);
    });
    if(isEditing && !isDraft && initialReturn?.items?.length) {
     const itemMap = new Map(initialReturn.items.map(i=>[i.invoiceItemId, i]));
     lines = lines.map(line=>{
      const retItem = itemMap.get(line.invoiceItemId);
      if(retItem) {
       return {
        ...line,
        availableQuantity: Number((Number(line.availableQuantity || 0) + Number(retItem.quantity || 0)).toFixed(3))
       };
      }
      return line;
     });
     for(const it of initialReturn.items) {
      if(it.conditionType==='REJECTED' && !it.invoiceItemId)continue;
      if(!lines.some(l=>l.invoiceItemId===it.invoiceItemId)) {
       lines.push({
        invoiceItemId: it.invoiceItemId,
        invoiceId: initialReturn.invoiceId,
        invoiceNumber: it.invoiceNumber || initialReturn.invoiceNumber,
        invoiceDate: it.invoiceDate || initialReturn.invoiceDate,
        productId: it.productId,
        productName: it.productName,
        productSku: it.productSku,
        availableQuantity: Number(it.quantity),
        soldQuantity: Number(it.soldQuantity || it.quantity),
        unitPrice: Number(it.unitPrice || 0),
        posDiscountRate: 0,
        posDiscountAmount: Number(it.posAmountDiscount || 0),
        invoiceDiscountRate: 0,
        cashDiscountRate: 0,
        netUnitAmount: Number(it.unitPrice || 0)
       });
      }
     }
    }
    setSources(lines);
    if(isDraft)setItems(initialReturn.items.map(item=>({productId:item.productId,productName:item.productName,productSku:item.productSku,quantity:Number(item.quantity),conditionType:item.conditionType,reason:item.reason || initialReturn.reason || '',plan:item.conditionType==='REJECTED'?{total:0,lines:[{productId:item.productId,returnQuantity:Number(item.quantity),returnAmount:0}],uncovered:0}:allocateReturn(lines.filter(line=>line.productId===item.productId),item.quantity)})));
    else if(initialDraft?.lines?.length){
     const byProduct=new Map();
     for(const dl of initialDraft.lines){
      const isRejOnly=dl.conditionType==='REJECTED' && !dl.invoiceItemId;
      const matched=isRejOnly?null:lines.find(s=>Number(s.invoiceItemId)===Number(dl.invoiceItemId));
      const pid=matched?.productId ?? dl.productId;
      if(!pid)continue;
      const key=String(pid);
      const qty=Number(dl.quantity || 0);
      const existing=byProduct.get(key);
      if(existing){existing.quantity=Number((existing.quantity+qty).toFixed(3));}
      else byProduct.set(key,{productId:pid,productName:matched?.productName || dl.productName || 'Product',productSku:matched?.productSku || dl.productSku || '',quantity:qty,conditionType:dl.conditionType || 'RESTOCKABLE',reason:dl.reason || '',isRejectedOnly:isRejOnly});
     }
     setItems([...byProduct.values()].map(entry=>({
      productId:entry.productId,productName:entry.productName,productSku:entry.productSku,quantity:entry.quantity,conditionType:entry.conditionType,reason:entry.reason,
      plan:entry.isRejectedOnly
       ?{total:0,lines:[{productId:entry.productId,productName:entry.productName,productSku:entry.productSku,returnQuantity:entry.quantity,returnAmount:0}],uncovered:0}
       :allocateReturn(lines.filter(s=>String(s.productId)===String(entry.productId)),entry.quantity),
     })));
    }
  }).catch(error=>{if(active)setSourceLoadError(error.response?.data?.message || 'Could not load customer invoices. Retry before adding products.');})
    .finally(()=>{if(active)setLoading(false);});
  return()=>{active=false;};
 },[customerId,retry,isEditing,isDraft,onTrip,initialDeliveryId,initialDraft]);

 useEffect(()=>{
  if(initialReturn?.items?.length){
   const mappedItems=initialReturn.items.map(item=>({
    productId:item.productId,
    productName:item.productName,
    productSku:item.productSku,
    quantity:Number(item.quantity),
    conditionType:item.conditionType || 'RESTOCKABLE',
    reason:item.reason || initialReturn.reason || '',
    plan:{
     total:Number(item.totalAmount || 0),
     lines:[{
      invoiceItemId:item.invoiceItemId,
      productId:item.productId,
      productName:item.productName,
      productSku:item.productSku,
      invoiceId:initialReturn.invoiceId,
      invoiceNumber:item.invoiceNumber || initialReturn.invoiceNumber,
      invoiceDate:item.invoiceDate || initialReturn.invoiceDate,
      returnQuantity:Number(item.quantity),
      unitPrice:Number(item.unitPrice || 0),
      posDiscount:Number(item.posAmountDiscount || 0),
      invoiceDiscount:Number(item.invoiceDiscount || 0),
      cashDiscount:Number(item.cashDiscount || 0),
      returnAmount:Number(item.totalAmount || 0)
     }]
    }
   }));
   const grouped=new Map();
   for(const item of mappedItems){
    const existing=grouped.get(item.productId);
    if(existing){existing.quantity+=item.quantity;existing.plan.total+=item.plan.total;existing.plan.lines.push(...item.plan.lines);}
    else grouped.set(item.productId,item);
   }
   setItems([...grouped.values()]);
   if(initialReturn.reason)setReason(initialReturn.reason);
  }
 },[initialReturn]);

 useEffect(()=>{createKey.current=null;},[items,customerId]);

 const resetEntry=()=>{
  setSelected(null);
  setQuery('');
  setQuantity('');
  setReason('');
  setCondition('RESTOCKABLE');
  setEntryHint('');
  setEditingProductId(null);
 };

 const changeCustomer=id=>{
  if(isEditing)return;
  setCustomerId(id);
  setItems([]);
  setSelected(null);
  setQuery('');
  setEntryHint('');
  setError('');
 };

 const productSearchQuery = (selected && !query ? '' : query).trim().toLowerCase();

 useEffect(()=>{
  if(!customerId){setCatalogProducts([]);return;}
  let active=true;
  const timer=setTimeout(()=>{
   Promise.resolve(salesReturnApi.searchProducts?.(productSearchQuery)).then(response=>{
    if(!active)return;
    const rows=unwrap(response);
    setCatalogProducts(Array.isArray(rows)?rows:rows?.content || []);
   }).catch(()=>{
    if(active)setCatalogProducts([]);
   });
  },productSearchQuery ? 150 : 0);
  return()=>{active=false;clearTimeout(timer);};
 },[customerId,productSearchQuery]);

 const invoicedProducts=Object.values(sources.reduce((map,line)=>{
  const entry=map[line.productId] ||= {id:line.productId,name:line.productName,sku:line.productSku,status:line.productStatus,available:0,lines:[]};
  entry.available=Number((entry.available+Number(line.availableQuantity)).toFixed(3));
  entry.lines.push(line);
  return map;
 },{}));

 const allAvailableProducts = [...invoicedProducts];
 for(const p of catalogProducts){
  if(!allAvailableProducts.some(existing=>String(existing.id)===String(p.id))){
   allAvailableProducts.push({id:p.id,name:p.name,sku:p.sku || '',status:p.status,available:0,lines:[]});
  }
 }

 const products=allAvailableProducts
  .filter(product=>(!product.status || String(product.status).toUpperCase()!=='DRAFT') && (!items.some(item=>String(item.productId)===String(product.id)) || String(product.id)===String(editingProductId)) && (product.name+' '+product.sku).toLowerCase().includes(productSearchQuery));

 const quantityError=numberError(quantity,'Return quantity',{positive:true,decimals:3});
 const preview=selected && selected.lines?.length && !quantityError?allocateReturn(selected.lines,quantity):null;
 const previewLines = (preview?.lines?.length)
   ? preview.lines
   : (selected?.lines || []).map(line => {
       const q = Number(quantity) > 0 ? Math.min(Number(quantity), Number(line.availableQuantity || 0)) : Number(line.availableQuantity || 0);
       const gross = Number(line.unitPrice || 0) * q;
       const posDiscount = gross * Number(line.posDiscountRate || 0) / 100 + Number(line.posDiscountAmount || 0) * q;
       const basis = gross - posDiscount;
       const invoiceDiscount = basis * Number(line.invoiceDiscountRate || 0) / 100;
       const cashDiscount = basis * Number(line.cashDiscountRate || 0) / 100;
       const netUnit = line.netUnitAmount != null ? Number(line.netUnitAmount) : (q > 0 ? Math.max(0, basis - invoiceDiscount - cashDiscount) / q : Number(line.unitPrice || 0));
       const returnAmount = Number((netUnit * q).toFixed(2));
       return {
         ...line,
         returnQuantity: q,
         posDiscount,
         invoiceDiscount,
         cashDiscount,
         returnAmount
       };
     });

 const selectProduct=product=>{
  setSelected(product);
  const hasInvoice = Boolean(product?.lines?.length);
  if(!hasInvoice){
    setCondition('REJECTED');
    if(!reason.trim()) setReason('No invoice');
  } else {
    if(condition==='REJECTED' && !editingProductId){
      setCondition('RESTOCKABLE');
    }
    if(reason.trim().toLowerCase()==='no invoice'){
      setReason('');
    }
  }
  setQuery('');
  setEntryHint('');
  setError('');
  setProductOpen(false);
 };

 const handleProductClear=()=>{
  setSelected(null);
  setQuery('');
  setEntryHint('');
  setError('');
  setProductOpen(true);
  searchRef.current?.focus();
 };

 const startEditItem=item=>{
  setEditingProductId(item.productId);
  const prod = invoicedProducts.find(p=>String(p.id)===String(item.productId)) ||
    { id: item.productId, name: item.productName, sku: item.productSku, available: item.quantity, lines: item.plan.lines.filter(line=>line.invoiceItemId!=null) };
  setSelected(prod);
  setQuantity(String(item.quantity));
  setCondition(item.conditionType || 'RESTOCKABLE');
  setReason(item.reason || '');
  setProductOpen(false);
  searchRef.current?.focus();
 };

 useEffect(()=>{
  if(initialProductOpened.current || initialEditProductId==null || loading || sourceLoadError)return;
  const item=items.find(item=>String(item.productId)===String(initialEditProductId));
  if(!item)return;
  initialProductOpened.current=true;
  startEditItem(item);
  document.getElementById('sales-return-quantity-input')?.focus();
  document.getElementById('sales-return-quantity-input')?.select();
 },[initialEditProductId,items,loading,sourceLoadError]);

 const cancelItemEdit=()=>{
  setEditingProductId(null);
  resetEntry();
 };

 const productDisplayValue=query!==''?query:selected?`${selected.name} · ${selected.sku}`:'';

 const add=()=>{
  setEntryHint('');
  if(!selected){setEntryHint('Choose a product from the list.');return;}
  if(isEditing && !isDraft){
   const originalProducts=new Set((initialReturn.items || []).map(item=>String(item.productId)));
   if(originalProducts.size===1 && !originalProducts.has(String(selected.id))){setEntryHint('This SR belongs to one product. Create a new sales return for another product.');return;}
  }
  const hasInvoice = Boolean(selected.lines && selected.lines.length);
  if(!hasInvoice && condition!=='REJECTED'){setEntryHint('Products without an invoice can only be added as Rejected.');return;}
  if(!reason.trim()){setEntryHint('Choose a return reason before adding this product.');return;}
  if(quantityError){setEntryHint(quantityError);return;}
  if(hasInvoice && preview && preview.uncovered>0){setEntryHint('Only '+selected.available+' units remain returnable on eligible invoices.');return;}
  const itemPlan = hasInvoice
    ? preview
    : { total: 0, lines: [{ productId: selected.id, returnQuantity: Number(quantity), returnAmount: 0 }], uncovered: 0 };
  const newItem = { productId: selected.id, productName: selected.name, productSku: selected.sku, quantity: Number(quantity), conditionType: condition, reason: reason.trim(), plan: itemPlan };
  if(editingProductId) {
   setItems(previous=>previous.map(it=>it.productId===editingProductId ? newItem : it));
   setEditingProductId(null);
  } else {
   setItems(previous=>[...previous.filter(it=>it.productId!==selected.id), newItem]);
  }
  resetEntry();
  setError('');
  searchRef.current?.focus();
 };

 const saveReason=async name=>{
  if(reasonSaving)return;
  setReasonSaving(true);
  setReasonSaveError('');
  try{
   const saved=unwrap(await salesReturnApi.addReason(name));
   if(!saved?.name || saved.id==null)throw new Error('The reason could not be saved. Try again.');
   setReasons(previous=>combineReasons([...previous,saved]));
   setReason(saved.name);
   setError('');
   setShowReason(false);
   setReasonLoadError('');
  }catch(error){
   setReasonSaveError(error.response?.data?.message || error.message || 'Could not save this reason. Try again.');
  }finally{
   setReasonSaving(false);
  }
 };

 const total=items.reduce((sum,item)=>sum+item.plan.total,0);

 const customerPayload=()=>{
  const planned=items.map(item=>isDraft && item.conditionType!=='REJECTED'?{...item,plan:allocateReturn(sources.filter(line=>line.productId===item.productId),item.quantity)}:item);
  return {customerId:Number(customerId),returnDate:initialReturn?.returnDate || new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Colombo'}),reason:items.map(item=>item.reason).filter((value,index,all)=>value && all.indexOf(value)===index).join('; '),items:planned.map(item=>({productId:item.productId,quantity:item.quantity,conditionType:item.conditionType,reason:item.reason})),expectedAllocations:planned.filter(item=>item.conditionType!=='REJECTED').flatMap(item=>item.plan.lines.map(line=>({invoiceItemId:line.invoiceItemId,quantity:line.returnQuantity})))};
 };
 const saveDraft=async()=>{
  if(busy || reasonSaving || !customerId || !items.length)return;
  if(selected){setError('Add or update the selected product before saving the draft.');return;}
  setBusy(true);setError('');
  try{
   createKey.current ||= crypto.randomUUID();
   const response=await salesReturnApi.saveCustomerDraft(isDraft?initialReturn.id:null,customerPayload(),createKey.current);
   onDraftSaved?.(unwrap(response));
  }catch(error){setError(error.response?.data?.message || error.message || 'Could not save the draft. Try again.');}
  finally{setBusy(false);}
 };

 const save=async event=>{
  event.preventDefault();
  if(busy || reasonSaving)return;
  setRequired(true);

  if(isEditing && !isDraft) {
   if(!items.length) {
    setError('Sales return must contain at least one product.');
    return;
   }
   if(selected) {
    setError('Add or update the selected product before saving the return.');
    return;
   }
   setBusy(true);
   setError('');
   try {
    const lines = items.flatMap(item => item.plan.lines.map(line => ({
     invoiceItemId: line.invoiceItemId,
     productId: item.productId,
     quantity: line.returnQuantity,
     conditionType: item.conditionType,
     reason: item.reason || reason
    })));
    const response = await salesReturnApi.update(initialReturn.id, {
     reason: reason || initialReturn.reason,
     returnDate: initialReturn.returnDate,
     lines
    });
    onSaved([unwrap(response)]);
   } catch(error) {
    setError(error.response?.data?.message || error.message || 'Could not update the return.');
   } finally {
    setBusy(false);
   }
   return;
  }

  if(!customerId || !items.length || loading || sourceLoadError){
   setError("Select a customer, then add returned products with a reason and condition.");
   return;
  }
  if(selected){
   setError('Add the selected product to the table before creating the return.');
   return;
  }
  setBusy(true);
  setError('');
  try{
   createKey.current ||= crypto.randomUUID();
   const payload=customerPayload();
   const deliveryLines=items.flatMap(item=>item.plan.lines.map(line=>({
    invoiceItemId:line.invoiceItemId,productId:item.productId,quantity:line.returnQuantity,
    conditionType:item.conditionType,reason:item.reason,
   })));
   const response=onTrip
    ? (reviewMode
      ? await salesReturnApi.createDeliveryReturn(initialDeliveryId,initialCustomerId,{
        expectedVersion:initialDraft?.recordVersion ?? null,
        lines:deliveryLines,
      },createKey.current)
      : await salesReturnApi.saveDeliveryDraft(initialDeliveryId,initialCustomerId,{
        expectedVersion:initialDraft?.recordVersion ?? null,
        invoiceId:initialTripInvoiceId ?? null,
        lines:deliveryLines,
      }))
    : isDraft?await salesReturnApi.submitCustomerDraft(initialReturn.id,payload,createKey.current):await salesReturnApi.createCustomer(payload,createKey.current);
   onSaved(unwrap(response));
  }catch(error){
   setError(error.response?.data?.message || error.message || 'Could not create the return. Refresh customer invoices and try again.');
  }finally{
   setBusy(false);
  }
 };

 const openSourceInvoice=async line=>{
  try{
   const response=await salesReturnApi.invoiceDetails(null,customerId,line.invoiceId);
   setViewInvoice(unwrap(response));
   return;
  }catch(error){
   try{
    const response=await salesApi.getById(line.invoiceId);
    const invoice=unwrap(response);
    if(invoice){setViewInvoice(invoice);return;}
   }catch{}
   setError(error.response?.data?.message || 'Could not load the source invoice. Try again.');
  }
 };

 const lineDiscount=line=>{
  if(!line.invoiceItemId && (!line.invoiceNumber || line.invoiceNumber === 'No invoice')) return 0;
  const comp=Number(line.posDiscount || 0)+Number(line.invoiceDiscount || 0)+Number(line.cashDiscount || 0);
  if(comp>0) return Number(comp.toFixed(2));
  const gross=Number(line.unitPrice || 0)*Number(line.returnQuantity || 0);
  return Number(Math.max(0,gross-Number(line.returnAmount || 0)).toFixed(2));
 };

 return <form className={`grn-page grn-form sales-return-workspace${viewOnly ? ' sales-return-view-only' : ''}`} aria-label={viewOnly ? 'View sales return' : 'New sales return'} noValidate onSubmit={save}>
  <header className="sales-return-editor-header">
    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
     <div className="sales-return-header-icon-box">
      <RotateCcw size={20}/>
     </div>
     <div>
      <h2 className="erp-dialog-title" style={{ color: '#0f172a', margin: 0, fontWeight: 700 }}>{viewOnly ? 'View Sales Return' : reviewMode ? `Review Sales Return${initialDraft?.deliveryNumber ? `: ${initialDraft.deliveryNumber}` : ''}` : isDraft ? `Sales Return Draft: ${initialReturn.returnNumber}` : isEditing ? `Edit Sales Return: ${initialReturn.returnNumber}` : onTrip ? 'Send to Sales Return Review' : 'New Sales Return'}</h2>
      {onTrip && <p className="erp-page-description">{[reviewMode || viewOnly ? initialDraft?.invoiceNumber : null, deliveryCustomerName].filter(Boolean).join(' · ')}</p>}
      {!onTrip && <p style={{ fontSize: 'var(--erp-text-small)', color: '#64748b', margin: '1px 0 0 0' }}>{isEditing ? 'Update returned quantities, conditions, or reasons.' : 'Search a customer and product, then choose the reason and condition.'}</p>}
     </div>
    </div>
    <button type="button" className="purchase-inspection-close" aria-label="Close sales return editor" disabled={busy || reasonSaving} onClick={onClose}><X size={18}/></button>
   </header>
  <div className="grn-form-body"><div className="grn-form-content"><div className="grn-workspace">
    {!viewOnly && <fieldset className="grn-entry sales-return-entry" disabled={busy}>
     <div className="sales-return-entry-scroll" role="region" aria-label="Sales return entry fields">
      <div className="sales-return-customer-date">
       <div className="sales-return-customer-field">
        {onTrip ? <>
         <label htmlFor="sales-return-trip-customer">Customer</label>
         <input id="sales-return-trip-customer" className="erp-field sales-return-readonly-customer" value={deliveryCustomerName} readOnly />
        </> : <CustomerSearch customers={customers} value={customerId} onChange={changeCustomer} ariaLabel="Sales return customer" required showAddress compactResults className="sales-return-customer-search" showContactDetails={false} placeholder="Search customer by name, address or ID..." disabled={busy || isEditing}/>}
        {required && !customerId && <small className="sales-return-error">This is required</small>}
       </div>

      </div>

      <div className="sales-return-product-quantity">
       <div className="purchase-product-search supplier-search-container sales-return-product-search" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setProductOpen(false);}}>
        <label>Product *</label>
        <div className="purchase-search-input">
          <Search size={16}/>
          <input
            ref={searchRef}
            className="erp-field"
            role="combobox"
            aria-label="Search returned product"
            aria-expanded={Boolean(productOpen)}
            aria-controls="return-product-results"
            disabled={!customerId || busy || loading || Boolean(sourceLoadError)}
            placeholder="Search product name or code..."
            onFocus={e=>{setProductOpen(true);e.target.select?.();}}
            onClick={e=>{setProductOpen(true);e.target.select?.();}}
            value={productDisplayValue}
            onKeyDown={event=>{if(event.key==='ArrowDown'){event.preventDefault();document.querySelector('#return-product-results [role="option"]')?.focus();}if(event.key==='Escape')setProductOpen(false);}}
            onChange={event=>{const nextVal=event.target.value;setQuery(nextVal);if(selected)setSelected(null);setProductOpen(true);}}
          />
          {(Boolean(selected) || Boolean(query)) && !busy && (
            <button
              type="button"
              className="customer-search-clear"
              aria-label="Clear product search"
              onClick={handleProductClear}
            >
              <X size={15}/>
            </button>
          )}
        </div>
        {productOpen && <div id="return-product-results" className="purchase-product-results" role="listbox" aria-label="Products">{products.slice(0,40).map(product=><button key={product.id} role="option" aria-selected={selected?.id === product.id} type="button" className="sales-return-product-option" disabled={loading || Boolean(sourceLoadError)} onMouseDown={event=>event.preventDefault()} onClick={()=>selectProduct(product)}><span className="sales-return-product-name">{product.name}</span><span className="sales-return-product-code">{product.sku}</span></button>)}{!products.length && <p>{!customerId?'Choose a customer.':loading?'Loading products…':sourceLoadError?sourceLoadError:'No matching products found.'}</p>}</div>}
       </div>
       <div className="sales-return-quantity-field">
        <label htmlFor="sales-return-quantity-input">Quantity *</label>
        <input id="sales-return-quantity-input" className="erp-field" aria-label="Return quantity" aria-invalid={Boolean(quantity && (quantityError || preview?.uncovered>0))} aria-describedby={preview?.uncovered>0?'sales-return-quantity-warning':undefined} inputMode="decimal" value={quantity} onChange={event=>{if(/^\d*(?:\.\d{0,3})?$/.test(event.target.value)){setQuantity(event.target.value);setEntryHint('');setError('');}}}/>
        {required && quantityError && <small className="sales-return-error">{quantityError}</small>}
       </div>
      </div>
      {required && !selected && !items.length && <small className="sales-return-error">Product is required</small>}
      {loading && <ReturnNotice kind="status" label="Loading">Loading customer invoices…</ReturnNotice>}
      {sourceLoadError && <ReturnNotice onRetry={()=>setRetry(value=>value+1)} retryLabel="Retry loading products" disabled={busy || loading}>{sourceLoadError}</ReturnNotice>}

      {preview?.uncovered>0 && <p id="sales-return-quantity-warning" className="sales-return-quantity-warning" role="alert">Only {selected.available} units are available to return.</p>}
      <section className="sales-return-source-preview sales-return-invoice-card" aria-label="Selected product invoice details">
        {selected ? (
          <>
            {!selected.lines.length && <ReturnNotice label="No Invoice">No invoice found — this product is not on any On Delivery, Delivered, or Pickup invoice for this customer and can only be marked as Rejected.</ReturnNotice>}
            {selected.lines.length > 0 && previewLines.length > 0 && (
              <div className="sales-return-invoice-list-heading">
                <strong>Source Invoices ({new Set(previewLines.map(line=>line.invoiceId || line.invoiceNumber)).size})</strong>
                <span>Newest first</span>
              </div>
            )}
            {selected.lines.length > 0 && previewLines.map((line,index)=><article role="button" tabIndex={0} className="sales-return-invoice-article" aria-label={`View source invoice ${line.invoiceNumber}`} key={line.invoiceItemId} onClick={()=>openSourceInvoice(line)} onKeyDown={event=>{if(event.key==='Enter' || event.key===' '){event.preventDefault();openSourceInvoice(line);}}}>
              <div className="sales-return-invoice-header">
                <div className="sales-return-invoice-reference">
                  <strong><span className="sales-return-invoice-index">{index+1}</span>{line.invoiceNumber}</strong>
                  <span className="sales-return-invoice-date"><time title="Invoice date" dateTime={line.invoiceDate}>{line.invoiceDate || '—'}</time></span>
                </div>
                <span className="sales-return-view-invoice-link" title="Click to view full invoice"><FileText size={12}/>View Invoice</span>
              </div>
              <dl className="sales-return-invoice-metrics">
                <div><dt>Unit price</dt><dd>{returnMoney(line.unitPrice)}</dd></div>
                <div><dt>Invoice Qty</dt><dd><strong>{line.soldQuantity ?? line.availableQuantity}</strong></dd></div>
                <div className="sales-return-invoice-total"><dt>Total</dt><dd><strong>{returnMoney(line.returnAmount)}</strong></dd></div>
                <div><dt>Line discount</dt><dd>{returnMoney(line.posDiscount)}</dd></div>
                <div><dt>Overall discount</dt><dd>{returnMoney(line.invoiceDiscount)}</dd></div>
                <div><dt>Cash discount</dt><dd>{returnMoney(line.cashDiscount)}</dd></div>
              </dl>
            </article>)}
            {selected.lines.length > 0 && (!quantity || Number(quantity) <= 0) && <p className="sales-return-entry-hint">Enter a return quantity to calculate exact refund amounts.</p>}
          </>
        ) : (
          <div className="sales-return-invoice-placeholder">
            <div className="sales-return-invoice-placeholder-header">
              <FileText size={13} className="sales-return-placeholder-icon" />
              <span className="sales-return-placeholder-title">Source Invoice Preview</span>
            </div>
            <p className="sales-return-placeholder-text">
              {!customerId
                ? 'Select a customer above to load On Delivery, Delivered, or Pickup invoice products.'
                : !loading && !sourceLoadError && !sources.length
                  ? 'No On Delivery, Delivered, or Pickup invoices with returnable products found for this customer.'
                  : 'Choose a product from this customer\'s On Delivery, Delivered, or Pickup invoices to inspect its source invoice, invoiced quantity, and return calculation.'}
            </p>
          </div>
        )}
      </section>

      <div className="sales-return-reason-condition">
       <div className="sales-return-reason-field">
        <div className="sales-return-reason-heading">
          <label htmlFor="sales-return-product-reason">Reason *</label>
          <button type="button" className="sales-return-add-reason" aria-label="Add return reason" disabled={busy} onClick={()=>{setReasonSaveError('');setShowReason(true);}}>
            <Plus size={12}/>Add Reason
          </button>
        </div>
        <FilterSelect id="sales-return-product-reason" variant="field" searchable aria-label="Sales return reason" value={reason} disabled={reasonsLoading || busy} onChange={event=>{if(event.target.value==='__NEW_REASON__'){setReasonSaveError('');setShowReason(true);return;}setReason(event.target.value);setError('');}}>
          <option value="">{reasonsLoading?'Loading reasons…':'Select return reason'}</option>
          {selected && !selected.lines?.length && <option value="No invoice">No invoice</option>}
          {reasons.filter(row => row.name.toLowerCase() !== 'no invoice').map(row=><option key={row.id} value={row.name}>{row.name}</option>)}
          <option value="__NEW_REASON__">+ Add New Reason...</option>
        </FilterSelect>
        {required && (selected || !items.length) && !reason && <small className="sales-return-error">This is required</small>}
        {reasonLoadError && <ReturnNotice onRetry={()=>setReasonRetry(value=>value+1)} disabled={busy || reasonsLoading}>{reasonLoadError}</ReturnNotice>}
       </div>
       <div className="sales-return-condition-field">
        <div className="sales-return-condition-heading">
         <label htmlFor="sales-return-product-condition">Condition *</label>
        </div>
        <FilterSelect id="sales-return-product-condition" variant="field" required searchable={false} aria-label="Returned product condition" value={condition} disabled={busy} onChange={event=>{setCondition(event.target.value);}}>
         <option value="RESTOCKABLE" disabled={Boolean(selected && !selected.lines?.length)}>Good Return</option>
         <option value="DAMAGED" disabled={Boolean(selected && !selected.lines?.length)}>Damaged</option>
         <option value="REJECTED">Rejected</option>
        </FilterSelect>
       </div>
      </div>
      {selected && condition==='DAMAGED' && <ReturnNotice label="Stock Notice">Damaged products are not added back to available inventory.</ReturnNotice>}
     </div>
      <div className="sales-return-entry-actions">
        {editingProductId ? (
          <div className="sales-return-entry-button-row">
            <button type="button" className="erp-button erp-button-primary sales-return-add-product" disabled={!customerId || busy || reasonSaving} onClick={add}>
              <Edit2 size={15}/>
              Update Product
            </button>
            <button type="button" className="allocation-secondary sales-return-cancel" onClick={cancelItemEdit}>
              Cancel line edit
            </button>
          </div>
        ) : (
          <button type="button" className="erp-button erp-button-primary sales-return-add-product" disabled={!customerId || busy || reasonSaving} onClick={add}>
            <Plus size={15}/>
            Add Product
          </button>
        )}
        {entryHint && <ReturnNotice>{entryHint}</ReturnNotice>}
        {error && <ReturnNotice disabled={busy} retryLabel="Refresh eligible invoices" onRetry={customerId && error.includes('invoice')?()=>{setItems([]);resetEntry();setRetry(value=>value+1);}:undefined}>{error}</ReturnNotice>}
      </div>
    </fieldset>}
    <section className="grn-items sales-return-items" aria-label="Return invoice allocations">
     {viewOnly && (
       <dl className="sales-return-view-summary" aria-label="Sales return summary">
         <div><dt>Customer</dt><dd>{deliveryCustomerName || '—'}</dd></div>
         <div><dt>Invoice #</dt><dd>{initialDraft?.invoiceNumber || '—'}</dd></div>
         <div><dt>Products</dt><dd>{items.length} ({Number(items.reduce((sum,item)=>sum+Number(item.quantity || 0),0).toFixed(3))} units)</dd></div>
         <div><dt>Return Total</dt><dd><strong>{returnMoney(total)}</strong></dd></div>
       </dl>
     )}
     <div className="sales-return-table-heading"><h3>Return Products ({items.length})</h3><span className="sales-return-units">Total units: <strong>{Number(items.reduce((sum,item)=>sum+Number(item.quantity || 0),0).toFixed(3))}</strong></span></div>
     <div className="grn-table-scroll erp-table-frame"><table className="erp-table sales-return-product-table"><thead><tr>{(viewOnly?['Product Name / Code','Qty','Reason','Discount','Total','Condition']:['Product Name / Code','Qty','Discount','Total','Condition','Action']).map(label=><th className={`erp-table-heading${['Qty','Discount','Total'].includes(label)?' erp-table-number':label==='Action'?' erp-table-actions':''}`} key={label} style={['Qty','Discount','Total','Action'].includes(label)?{textAlign:'right'}:label==='Condition'?{textAlign:'center'}:undefined}>{label}</th>)}</tr></thead><tbody>{items.flatMap(item=>(item.plan.lines.length?item.plan.lines:[{returnQuantity:item.quantity,returnAmount:0,invoiceNumber:'No invoice'}]).map(line=>{
      const hasInvoice = Boolean(line.invoiceItemId || (line.invoiceNumber && line.invoiceNumber !== 'No invoice' && line.invoiceNumber !== 'Invoice quantity unavailable'));
      return (
        <tr key={item.productId+'-'+line.invoiceItemId} tabIndex={0} aria-label={`View return details ${item.productName}`} onClick={()=>setViewItem({item,line})} onKeyDown={event=>{if(event.target===event.currentTarget && ['Enter',' '].includes(event.key)){event.preventDefault();setViewItem({item,line});}}}>
          <td><strong className="sales-return-table-product-name">{item.productName}</strong><small className="sales-return-table-product-code">{item.productSku || item.productId}</small></td>
          <td style={{textAlign:'right'}}><span className="sales-return-row-qty"><strong>{line.returnQuantity}</strong></span>{(line.soldQuantity != null || line.availableQuantity != null) && <small className="sales-return-row-inv-qty" title="Quantity in source invoice">Inv: {line.soldQuantity ?? line.availableQuantity}</small>}</td>
          {viewOnly && <td>{item.reason || '—'}</td>}
          <td style={{textAlign:'right'}}>{hasInvoice ? returnMoney(lineDiscount(line)) : '—'}</td>
          <td style={{textAlign:'right'}}><strong>{hasInvoice ? returnMoney(line.returnAmount) : '—'}</strong></td>
          <td className="sales-return-table-condition" style={{textAlign:'center'}}><StatusBadge status={item.conditionType==='RESTOCKABLE'?'GOOD_RETURN':item.conditionType} label={conditionLabel(item.conditionType)}/></td>
          {!viewOnly && <td className="erp-table-actions" style={{textAlign:'right'}}><div className="sales-return-row-actions"><button type="button" className="erp-table-icon-action" disabled={busy} aria-label={'Edit '+item.productName} title="Edit product in return" onClick={event=>{event.stopPropagation();startEditItem(item);}}><Edit2 size={14}/></button><button type="button" className="erp-table-icon-action" data-tone="danger" disabled={busy} aria-label={'Delete '+item.productName} title="Delete product from return" onClick={event=>{event.stopPropagation();setRemoveItem(item);}}><Trash2 size={14}/></button></div></td>}
        </tr>
      );
     }))}{!items.length && <tr><td colSpan={6} className="sales-return-products-empty"><div className="sales-return-empty-content"><span className="sales-return-empty-icon" aria-hidden="true"><FileText size={24}/></span><strong>No Return Products Added</strong><p>Select a customer and product, then choose the reason, condition and quantity. Click Add Product to include it here.</p></div></td></tr>}</tbody></table></div>
    <footer className="grn-form-actions sales-return-actions"><span className="sales-return-footer-total" aria-live="polite">Return Total <strong>{returnMoney(total)}</strong></span><div><button type="button" className="erp-button allocation-secondary sales-return-cancel" disabled={busy} onClick={onClose}>{viewOnly ? 'Close' : 'Cancel'}</button>{viewOnly ? <button type="button" className="erp-button erp-button-primary allocation-primary" onClick={()=>setViewOnly(false)}><Edit2 size={15}/>Edit Sales Return</button> : <>{!onTrip && (!isEditing || isDraft) && <button type="button" className="erp-button allocation-secondary sales-return-save-draft" disabled={busy || reasonSaving || !customerId || !items.length} onClick={saveDraft}>Save Draft</button>}<button type="submit" className="erp-button erp-button-primary allocation-primary" disabled={busy || loading || reasonSaving || Boolean(sourceLoadError)}>{busy?'Saving…':isEditing && !isDraft?'Update Return':(onTrip && !reviewMode)?'Send to Sales Return Review':'Create Sales Return'}</button></>}</div></footer>
    </section>


   </div></div></div>


   {removeItem && (
     <RemovalDialog
       item={removeItem}
       title="Remove return product?"
       description="Are you sure you want to remove this product and its invoice allocations from the return table?"
       confirmLabel="Remove product"
       onClose={() => setRemoveItem(null)}
       onConfirm={() => {
         setItems((previous) => previous.filter((item) => item.productId !== removeItem.productId));
         setRemoveItem(null);
       }}
     />
   )}
   {viewItem && <ReturnProductDetailsModal viewItem={viewItem} onClose={()=>setViewItem(null)} onOpenInvoice={openSourceInvoice} lineDiscount={lineDiscount} returnMoney={returnMoney}/>}
   {viewInvoice && createPortal(<InvoiceViewModal invoice={viewInvoice} zIndex={1700} onClose={()=>setViewInvoice(null)}/>,portalTarget?.current || document.body)}
   {showReason && <AddReturnReason busy={reasonSaving} error={reasonSaveError} onClose={()=>{if(!reasonSaving)setShowReason(false);}} onSave={saveReason}/>}
  </form>;
}
