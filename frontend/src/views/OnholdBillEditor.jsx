import {documentDateTime} from '../utils/documentDateTime';
import {useReasonedRemoval} from '../hooks/usePurchaseItemRemoval';
import React,{useEffect,useRef,useState} from 'react';
import {Trash2,RotateCcw,Save,X,FileCheck} from 'lucide-react';
import {salesApi} from '../api/apiClient';
import {useToast} from '../context/ToastContext';
import {warehouseGroups} from '../utils/heldWarehousePrint';
import {posRemarks,isCancelledBill} from '../utils/billRemarks';
import {onholdReviewMaximum} from '../utils/onholdReviewMaximum';
import {packingFields} from '../utils/invoicePacking';
import StatusBadge from '../components/StatusBadge';
import WarehouseReviewPackingDialog from '../components/WarehouseReviewPackingDialog';
import './GrnView.css';
import '../components/PurchasingAppearance.css';
import './OnholdBillEditor.css';

export default function OnholdBillEditor({bill,user,onBack,onSaved}) {
  const toast=useToast();
  const [lines,setLines]=useState(()=>bill.items.map(i=>({...i,approvedQuantity:String(i.quantity),reviewDiscountRate:String(i.discountRate || 0),reviewDiscountAmount:String(i.discountAmount || 0)})));
  const [warehousePacking,setWarehousePacking]=useState(bill.warehousePacking || {});
  const [packingOpen,setPackingOpen]=useState(false);
  const tableArea=useRef(null),quantityInputs=useRef(new Map()),workspace=useRef(null);
  const [activeId,setActiveId]=useState(bill.items[0]?.id);
  const [reviewed,setReviewed]=useState(()=>new Set());
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [reviewLimits,setReviewLimits]=useState(null),[loadingLimits,setLoadingLimits]=useState(true),[limitError,setLimitError]=useState('');
  useEffect(()=>{let alive=true;setLoadingLimits(true);setLimitError('');salesApi.getHeldReviewLimits(bill.id).then(response=>{if(alive)setReviewLimits(response.data?.data || response.data);}).catch(()=>{if(alive)setLimitError('Unable to load allocation and warehouse stock limits. Reopen this bill to try again.');}).finally(()=>{if(alive)setLoadingLimits(false);});return()=>{alive=false;};},[bill.id,bill.recordVersion]);
  const formatLimitQty=value=>{const n=Number(value || 0);return Number.isFinite(n)?String(Number(n.toFixed(2))):'0';};
  const maximum=line=>onholdReviewMaximum(line,lines,reviewLimits,bill.warehouseId);
  const maxDiscountAmount=line=>{const gross=Number(line.approvedQuantity || 0)*Number(line.unitPrice || 0);const maxTotal=Math.round(gross*20)/100;const rateUsed=Math.round(gross*Number(line.reviewDiscountRate || 0))/100;return Math.max(0,Number((maxTotal-rateUsed).toFixed(2)));};
  const groups=warehouseGroups(bill);
  const warehouseNames=[...new Set(groups.map(group=>group.name).filter(Boolean))].join(', ') || bill.warehouseName || bill.warehouseCode || '—';
  const update=(id,field,value)=>{setError('');setReviewed(previous=>{const next=new Set(previous);next.delete(id);return next;});setLines(previous=>previous.map(i=>i.id===id?{...i,[field]:value,...(field==='approvedQuantity'?{reviewDiscountAmount:(Number(i.approvedQuantity)>0?Number(i.reviewDiscountAmount)*Number(value)/Number(i.approvedQuantity):Number(i.discountAmount || 0)*Number(value)/Number(i.quantity || 1)).toFixed(2)}:{})}:i));};
  const {requestRemoval,removalDialog}=useReasonedRemoval({onRemove:line=>update(line.id,'approvedQuantity','0'),description:'Remove this product from the approved bill?'});
  const shown=lines;
  const revealRow=input=>{
    const area=tableArea.current,row=input.closest('tr');if(!area || !row)return;
    const bounds=area.getBoundingClientRect(),position=row.getBoundingClientRect(),header=area.querySelector('thead')?.getBoundingClientRect().height || 0;
    if(position.top<bounds.top+header)area.scrollTop+=position.top-bounds.top-header;
    else if(position.bottom>bounds.bottom)area.scrollTop+=position.bottom-bounds.bottom;
  };
  const focusQuantity=id=>{const input=quantityInputs.current.get(id);if(input && !input.disabled){input.focus({preventScroll:true});input.select();revealRow(input);}};
  useEffect(()=>{
    if(!loadingLimits && !limitError && (document.activeElement===document.body || workspace.current?.contains(document.activeElement)))focusQuantity(lines[0]?.id);
  },[loadingLimits,limitError]);
  const edited=line=>Number(line.approvedQuantity)!==Number(line.quantity) || Number(line.reviewDiscountRate)!==Number(line.discountRate || 0) || Number(line.reviewDiscountAmount)!==Number(line.discountAmount || 0);
  const inputFocus=(event,id)=>{setActiveId(id);event.target.select();revealRow(event.target);};
  const navigateProduct=(event,id)=>{
    if(event.key!=='Enter' || event.ctrlKey || event.metaKey || event.isComposing)return;
    event.preventDefault();
    const current=lines.find(line=>line.id===id);
    if(!current || current.approvedQuantity==='' || !Number.isFinite(Number(current.approvedQuantity)) || Number(current.approvedQuantity)<0 || Number(current.approvedQuantity)>maximum(current) || invalidDiscount(current)){setError('Correct this value before moving to the next product.');return;}
    setError('');
    if(!event.shiftKey)setReviewed(previous=>new Set(previous).add(id));
    const index=lines.findIndex(line=>line.id===id),next=lines[index+(event.shiftKey?-1:1)];
    if(next)focusQuantity(next.id);
  };
  const packingGroups=groups.filter(group=>lines.some(line=>String(line.warehouseId || bill.warehouseId)===group.id && Number(line.approvedQuantity)>0));
  const totalLine=i=>{const gross=Number(i.approvedQuantity || 0)*Number(i.unitPrice);return gross-Math.round(gross*Number(i.reviewDiscountRate || 0))/100-Number(i.reviewDiscountAmount || 0);};
  const invalidDiscount=i=>i.reviewDiscountRate==='' || i.reviewDiscountAmount==='' || Number(i.reviewDiscountRate)>20 || Number(i.reviewDiscountRate)<0 || Number(i.reviewDiscountAmount)<0 || totalLine(i)<0 || Number(i.approvedQuantity || 0)*Number(i.unitPrice)-totalLine(i)>(Math.round(Number(i.approvedQuantity || 0)*Number(i.unitPrice)*20)/100+.010001);
  const subtotal=lines.reduce((sum,i)=>sum+totalLine(i),0),total=(subtotal-Number(bill.discountAmount || 0))*(1+Number(bill.taxRate || 0)/100);
  const invalid=lines.some(invalidDiscount) || lines.some(i=>i.approvedQuantity==='' || !Number.isFinite(Number(i.approvedQuantity)) || Number(i.approvedQuantity)<0 || Number(i.approvedQuantity)>maximum(i)) || !lines.some(i=>Number(i.approvedQuantity)>0);
  const hasChanges=lines.some(edited);
  const allReviewed=lines.length>0 && lines.every(line=>reviewed.has(line.id));
  const remainingReviews=lines.filter(line=>!reviewed.has(line.id)).length;
  const save=async counts=>{
    if(busy || loadingLimits || limitError || invalid || !allReviewed)return;setWarehousePacking(counts);setBusy(true);setError('');
    try{const res=await salesApi.reviewHeld(bill.id,{expectedVersion:bill.recordVersion,remarks:hasChanges?'Warehouse review completed.':'Reviewed with no changes.',warehousePacking:Object.fromEntries(groups.map(group=>[group.id,{...counts[group.id],others:counts[group.id]?.others || 0}])),items:lines.map(i=>({itemId:i.id,approvedQuantity:Number(i.approvedQuantity),discountRate:Number(i.reviewDiscountRate),discountAmount:Number(i.reviewDiscountAmount)}))});onSaved(res.data?.data || res.data);}
    catch(e){setError(e.response?.data?.message || e.message || 'Unable to save the onhold bill.');}finally{setBusy(false);}
  };
  const openPacking=()=>{
    if(busy || loadingLimits || limitError || !['SENT_TO_WAREHOUSE','STOCK_ADJUSTED'].includes(bill.status))return;
    if(!allReviewed){
      const message=`Review all products before entering packing counts. ${remainingReviews} product${remainingReviews===1?'':'s'} still need${remainingReviews===1?'s':''} review. Press Enter on each product to confirm it.`;
      setError(message);toast?.addToast(message,'warning');focusQuantity(lines.find(line=>!reviewed.has(line.id))?.id);return;
    }
    if(invalid)return;setError('');setPackingOpen(true);
  };
  const shortcut=event=>{
    if((event.ctrlKey || event.metaKey) && event.key==='Enter' && !event.isComposing && !packingOpen && !removalDialog){event.preventDefault();event.stopPropagation();openPacking();}
  };
  return <section ref={workspace} onKeyDown={shortcut} className="erp-page onhold-review-page purchasing-no-shadows" data-focused="true" aria-labelledby="onhold-editor-title">
    <div className="grn-page onhold-editor">
    <header className="onhold-review-header"><div className="onhold-review-heading"><span className="onhold-review-symbol"><FileCheck size={20}/></span><div><div className="onhold-review-title-row"><h1 className="erp-dialog-title" id="onhold-editor-title">Warehouse Review</h1><StatusBadge status={bill.status}/></div><p>Review approved quantities and line discounts before confirming.</p></div></div><button type="button" className="erp-table-icon-action onhold-review-close" aria-label="Close warehouse review" disabled={busy} onClick={onBack}><X size={18}/></button></header>
    <div className="grn-form-body onhold-review-body">
    <div className="onhold-review-identity" aria-label="Onhold bill details">
      <div><span>Onhold bill number</span><strong>{bill.heldNumber}</strong></div>
      <div><span>Customer</span><strong>{bill.customerName || '—'}</strong></div>
      <div><span>Warehouse</span><strong>{warehouseNames}</strong></div>
      <div className="onhold-editor-total"><span>Approved bill total</span><strong>LKR {total.toFixed(2)}</strong></div>
      <div><span>Bill date</span><strong>{documentDateTime(bill.createdAt || bill.invoiceDate) || '—'}</strong></div>
      <div><span>Created by</span><strong>{[bill.createdByName || bill.createdBy,bill.createdByEmployeeCode].filter(Boolean).join(' · ') || '—'}</strong></div>
      <div className="onhold-review-remarks"><span>Remarks</span><strong>{posRemarks(bill) || '—'}</strong></div>
      {isCancelledBill(bill) && <div className="onhold-review-remarks"><span>Cancellation reason</span><strong>{bill.cancellationReason || '—'}</strong></div>}
    </div>
    {lines.some(invalidDiscount) && <p role="alert" className="held-error">Combined line discounts cannot exceed 20% of the approved product value. Enter a percentage from 0 to 20 and a non-negative amount.</p>}
    {(error || limitError) && <p role="alert" className="held-error">{error || limitError}</p>}
    <div className="onhold-review-workspace"><section className="onhold-review-products" aria-label="Products to review">
    <div className="onhold-review-guidance"><span role="status">Product {Math.max(0,lines.findIndex(line=>line.id===activeId)+1)} of {lines.length} · {reviewed.size} reviewed</span><span>Enter: confirm & next · Shift + Enter: previous · Tab: edit discounts · Ctrl + Enter: packing</span></div>
    <div ref={tableArea} className="erp-table-frame onhold-editor-lines"><table className="erp-table"><thead><tr>{['Product','Selling price','Selling qty','Approved qty','Discount %','Discount Rs.','Approved total','Actions'].map(t=><th className={`erp-table-heading${['Selling price','Selling qty','Approved qty','Discount %','Discount Rs.','Approved total'].includes(t)?' onhold-editor-number':t==='Actions'?' erp-table-actions':''}`} key={t}>{t}</th>)}</tr></thead><tbody>{lines.map(i=>{
      const removed=i.approvedQuantity!=='' && Number(i.approvedQuantity)===0;
      const maxQty=maximum(i);
      const availableToAdd=Math.max(0,Number((maxQty-(Number(i.approvedQuantity) || 0)).toFixed(2)));
      const maxDiscAmt=maxDiscountAmount(i);
      return <tr key={i.id} data-removed={removed} data-active={i.id===activeId} data-reviewed={reviewed.has(i.id)} data-changed={edited(i)} onClick={event=>{if(!event.target.closest('input,button'))focusQuantity(i.id);}}><td className="erp-table-cell onhold-editor-product"><strong title={i.productName}>{i.productName}</strong><small>{i.productSku}{removed?' · Removed from bill':edited(i)?' · Edited':''}{reviewed.has(i.id)?' · Reviewed':''}</small></td><td className="erp-table-cell onhold-editor-number">LKR {Number(i.unitPrice || 0).toFixed(2)}</td><td className="erp-table-cell onhold-editor-number">{i.quantity} {i.unitOfMeasure}</td>
        <td className="erp-table-cell onhold-editor-number"><input ref={node=>{if(node)quantityInputs.current.set(i.id,node);else quantityInputs.current.delete(i.id);}} data-changed={Number(i.approvedQuantity)!==Number(i.quantity)} onKeyDown={event=>navigateProduct(event,i.id)} aria-label={`Approved quantity ${i.productSku}`} className="erp-field onhold-quantity-input" type="text" inputMode="decimal" max={!loadingLimits && !limitError ? maxQty : undefined} data-max={maxQty} title={loadingLimits?'Checking limits…':`Original quantity: ${i.quantity}. Maximum approved quantity: ${formatLimitQty(maxQty)}`} aria-invalid={i.approvedQuantity==='' || !Number.isFinite(Number(i.approvedQuantity)) || Number(i.approvedQuantity)>maxQty} disabled={busy || loadingLimits || Boolean(limitError)} value={i.approvedQuantity} onFocus={event=>inputFocus(event,i.id)} onChange={e=>{const raw=e.target.value;if(!/^\d*(?:\.\d{0,2})?$/.test(raw))return;const clamped=(!loadingLimits && !limitError && raw!=='' && Number(raw)>maxQty)?formatLimitQty(maxQty):raw;update(i.id,'approvedQuantity',clamped);}}/><small className="onhold-qty-hint" aria-label={`Available stock for ${i.productSku}`} data-at-max={!loadingLimits && !limitError && availableToAdd===0 ? 'true' : undefined}>{loadingLimits?'Checking stock…':limitError?'Limit unavailable':`Avail: ${formatLimitQty(availableToAdd)} · Max: ${formatLimitQty(maxQty)}`}</small></td>
        {['reviewDiscountRate','reviewDiscountAmount'].map((field,index)=>{const isRate=index===0;const maxField=isRate?20:maxDiscAmt;return <td key={field} className="erp-table-cell onhold-editor-number"><input data-changed={Number(i[field])!==Number(index?i.discountAmount || 0:i.discountRate || 0)} title={`Original discount: ${index?i.discountAmount || 0:i.discountRate || 0}${index?' Rs.':'%'}`} onKeyDown={event=>navigateProduct(event,i.id)} className="erp-field onhold-discount-input" type="text" inputMode="decimal" max={maxField} aria-label={`${index?'Discount amount':'Discount percentage'} ${i.productSku}`} aria-invalid={invalidDiscount(i)} disabled={busy || removed || loadingLimits || Boolean(limitError)} value={i[field]} onFocus={event=>inputFocus(event,i.id)} onChange={event=>{const raw=event.target.value;if(!/^\d*(?:\.\d{0,2})?$/.test(raw))return;const clamped=(raw!=='' && Number(raw)>maxField)?formatLimitQty(maxField):raw;update(i.id,field,clamped);}}/>{isRate ? <small className="onhold-qty-hint">Max: 20%</small> : <small className="onhold-qty-hint">Max: Rs. {maxDiscAmt.toFixed(2)}</small>}</td>;})}
        <td className="erp-table-cell onhold-editor-number">LKR {totalLine(i).toFixed(2)}</td><td className="erp-table-cell erp-table-actions"><button className="erp-table-icon-action" disabled={busy} data-tone={removed?undefined:'danger'} aria-label={`${removed?'Restore':'Remove'} ${i.productSku}`} title={removed?'Restore product':'Remove product from bill'} onClick={()=>removed?update(i.id,'approvedQuantity',formatLimitQty(Math.min(Number(i.quantity || 0),maxQty))):requestRemoval(i)}>{removed?<RotateCcw size={15}/>:<Trash2 size={15}/>}</button></td></tr>;
    })}{!shown.length && <tr><td colSpan={8} className="erp-table-cell">No products to review.</td></tr>}</tbody></table></div>

    </section></div>
    </div>
    <footer className="onhold-editor-footer"><span className="onhold-review-save-hint">{allReviewed?'All products reviewed. Ready for packing.':`Review each product with Enter · ${remainingReviews} remaining`}</span><div className="onhold-editor-actions"><button type="button" className="erp-button review-secondary-button" disabled={busy} onClick={onBack}>Cancel</button><button type="button" className="erp-button erp-button-primary" disabled={busy || loadingLimits || Boolean(limitError) || invalid || !allReviewed || !['SENT_TO_WAREHOUSE','STOCK_ADJUSTED'].includes(bill.status)} title={allReviewed?'Enter packing counts and save':'Review every product with Enter first'} onClick={openPacking}><Save size={16}/>{busy?'Saving…':'Save review'}</button></div></footer>
    {packingOpen && allReviewed && <WarehouseReviewPackingDialog groups={packingGroups} initialPacking={warehousePacking} busy={busy} error={error} onClose={()=>!busy && setPackingOpen(false)} onConfirm={save}/>}
    {removalDialog}
    </div>
  </section>;
}
