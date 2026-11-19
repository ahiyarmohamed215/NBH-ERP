import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {X,Save,ChevronLeft,ChevronRight} from 'lucide-react';
import {packingFields,packingTotals,validPacking} from '../utils/invoicePacking';

export default function WarehouseReviewPackingDialog({groups,initialPacking,busy,error,onClose,onConfirm}) {
 const [values,setValues]=useState(()=>Object.fromEntries(groups.map(group=>[group.id,Object.fromEntries(packingFields.map(([key])=>[key,initialPacking?.[group.id]?.[key]?String(initialPacking[group.id][key]):'']))])));
 const [index,setIndex]=useState(0),[submitted,setSubmitted]=useState(false);
 const dialog=useRef(null),first=useRef(null);
 const group=groups[index];
 const normalized=Object.fromEntries(Object.entries(values).map(([id,row])=>[id,Object.fromEntries(packingFields.map(([key])=>[key,key==='othersText'?String(row[key] || '').trim():Number(row[key] || 0)]))]));
 const totals=packingTotals(normalized);
 const invalidGroup=id=>!packingFields.some(([key])=>values[id][key]!=='') || !validPacking(normalized[id]);
 useEffect(()=>{const previous=document.activeElement;first.current?.focus();return()=>previous?.focus?.();},[]);
 const keydown=event=>{
  if(event.key==='Enter' && event.target.tagName==='INPUT' && !event.isComposing){
   event.preventDefault();
   const inputs=[...dialog.current.querySelectorAll('input:not(:disabled)')];
   const next=inputs[inputs.indexOf(event.target)+(event.shiftKey?-1:1)];
   (next || (!event.shiftKey && dialog.current.querySelector('[type="submit"]')) || event.target).focus();
  }
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(!busy)onClose();}
  if(event.key==='Tab'){
   const controls=[...dialog.current.querySelectorAll('button:not(:disabled),input:not(:disabled)')];
   const start=controls[0],end=controls.at(-1);
   if(event.shiftKey && document.activeElement===start){event.preventDefault();end?.focus();}
   else if(!event.shiftKey && document.activeElement===end){event.preventDefault();start?.focus();}
  }
 };
 const confirm=event=>{event.preventDefault();if(busy)return;setSubmitted(true);const invalid=groups.findIndex(row=>invalidGroup(row.id));if(invalid>=0){setIndex(invalid);return;}if(validPacking(totals))onConfirm(Object.fromEntries(Object.entries(normalized).map(([id,row])=>[id,Object.fromEntries(Object.entries({...row,others:initialPacking?.[id]?.others || 0}).filter(([k,v])=>k!=='othersText' || Boolean(v)))])));};
 return createPortal(<div className="modal-backdrop review-packing-backdrop"><form ref={dialog} className="review-packing-dialog purchasing-no-shadows" role="dialog" aria-modal="true" aria-labelledby="review-packing-title" onKeyDown={keydown} onSubmit={confirm} noValidate>
  <header><div><h2 id="review-packing-title">Warehouse packing</h2><p>Enter packing counts or describe other packaging. Leave unused types blank.</p></div><button type="button" className="erp-table-icon-action" aria-label="Close warehouse packing" disabled={busy} onClick={onClose}><X size={18}/></button></header>
  <section><div className="review-packing-warehouse"><strong>{group?.name || `Warehouse ${group?.id}`}</strong>{groups.length>1 && <div><button type="button" className="erp-table-icon-action" aria-label="Previous packing warehouse" disabled={busy || index===0} onClick={()=>setIndex(index-1)}><ChevronLeft size={16}/></button><span>{index+1} of {groups.length}</span><button type="button" className="erp-table-icon-action" aria-label="Next packing warehouse" disabled={busy || index===groups.length-1} onClick={()=>setIndex(index+1)}><ChevronRight size={16}/></button></div>}</div>
   <div className="review-packing-fields">{packingFields.map(([key,label],fieldIndex)=><label key={key}>{label}<input ref={fieldIndex===0?first:undefined} className="erp-field" type="text" inputMode={key==='othersText'?'text':'numeric'} aria-label={`${label}${key==='othersText'?' details':' count'} ${group?.name || group?.id}`} disabled={busy} value={values[group?.id]?.[key] ?? ''} maxLength={key==='othersText'?1000:7} onChange={event=>{const value=event.target.value;if(key==='othersText' || /^\d*$/.test(value))setValues(previous=>({...previous,[group.id]:{...previous[group.id],[key]:value}}));}}/></label>)}</div>
   {submitted && group && invalidGroup(group.id) && <p className="held-error" role="alert">Required: enter a packing count or other packaging details for this warehouse. Counts must be whole numbers up to 1,000,000.</p>}
   {submitted && !validPacking(totals) && <p className="held-error" role="alert">Each combined packing count must be within 1,000,000.</p>}
   {error && <p role="alert" className="held-error">{error}</p>}
  </section>
  <footer><button type="button" className="erp-button review-secondary-button" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="erp-button erp-button-primary" disabled={busy}><Save size={16}/>{busy?'Saving…':'Confirm & Save Review'}</button></footer>
 </form></div>,document.body);
}
