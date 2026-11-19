import React,{useEffect,useId,useRef,useState} from 'react';
import {Search,X} from 'lucide-react';
import './PurchaseProductSearch.css';
import './DeliverySearch.css';

export default function DeliverySearch({deliveries=[],value,onChange,disabled=false,loading=false,scopeKey,renderOption,id='sales-return-delivery-select'}) {
 const [query,setQuery]=useState(''),[open,setOpen]=useState(false),[active,setActive]=useState(0);
 const input=useRef(null),listId=useId();
 const selected=deliveries.find(row=>String(row.id)===String(value));
 const matches=deliveries.filter(row=>[row.deliveryNumber,row.vehicleNumber,row.driverName,row.assistantStaffName,row.routeName,row.departureTime,row.scheduledDate].some(text=>String(text || '').toLowerCase().includes(query.trim().toLowerCase())));
 useEffect(()=>{setQuery('');setOpen(false);setActive(0);},[scopeKey]);
 useEffect(()=>{if(value){setQuery('');setOpen(false);}},[value]);
 useEffect(()=>{if(open)document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({block:'nearest'});},[active,open,listId]);
 const choose=row=>{if(!row)return;setQuery('');setOpen(false);onChange(row.id);};
 const clear=()=>{setQuery('');onChange('');setActive(0);setOpen(true);input.current?.focus();};
 return <div className="purchase-product-search supplier-search-container delivery-search-field" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}>
  <div className="purchase-search-input"><Search size={16}/><input ref={input} id={id} className="erp-field" role="combobox" aria-label="Sales return delivery" aria-required="true" aria-expanded={open && !disabled && !loading} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={open && matches[active]?`${listId}-${active}`:undefined} disabled={disabled || loading}
   placeholder={loading?'Loading deliveries…':'Search delivery number, vehicle, route or staff…'} value={query || (selected?[selected.deliveryNumber,selected.vehicleNumber,selected.routeName].filter(Boolean).join(' · '):'')}
   onFocus={event=>{setOpen(true);event.target.select();}} onClick={event=>{setOpen(true);event.target.select();}}
   onChange={event=>{setQuery(event.target.value);setActive(0);setOpen(true);if(value)onChange('');}}
   onKeyDown={event=>{if(event.key==='ArrowDown' || event.key==='ArrowUp'){event.preventDefault();if(!open){setOpen(true);setActive(0);}else setActive(index=>Math.max(0,Math.min(matches.length-1,index+(event.key==='ArrowDown'?1:-1))));}else if(event.key==='Enter'){event.preventDefault();if(open)choose(matches[active]);else setOpen(true);}else if(event.key==='Escape' && open){event.preventDefault();event.stopPropagation();setOpen(false);}else if(event.key==='Tab')setOpen(false);}}/>
   {(query || selected) && !disabled && !loading && <button type="button" className="customer-search-clear" aria-label="Clear delivery search" onClick={clear}><X size={15}/></button>}
  </div>
  {open && !disabled && !loading && <div id={listId} className="purchase-product-results delivery-search-results" role="listbox" aria-label="In Transit delivery search results">
   {matches.map((row,index)=><button key={row.id} id={`${listId}-${index}`} type="button" role="option" aria-selected={String(value)===String(row.id)} data-active={index===active} onMouseEnter={()=>setActive(index)} onMouseDown={event=>event.preventDefault()} onClick={()=>choose(row)}>{renderOption?renderOption({value:String(row.id),label:row.deliveryNumber}):row.deliveryNumber}</button>)}
   {!matches.length && <p role="status">{deliveries.length?'No matching In Transit deliveries.':'No In Transit deliveries available.'}</p>}
  </div>}
 </div>;
}
