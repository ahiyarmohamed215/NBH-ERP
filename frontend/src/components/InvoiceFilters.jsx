import React,{useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {SlidersHorizontal,ChevronDown,X} from 'lucide-react';
import FilterSelect from './FilterSelect';
import {dateRangePosition} from './DateRangePicker';

export default function InvoiceFilters({filters,onClearAll}){
 const [open,setOpen]=useState(false),[position,setPosition]=useState({});
 const trigger=useRef(null),panel=useRef(null),id=useId();
 const count=filters.filter(filter=>filter.value!=='ALL').length;
 const close=()=>{setOpen(false);trigger.current?.focus();};
 useLayoutEffect(()=>{
  if(!open)return;
  const reposition=()=>{const viewport=window.visualViewport;setPosition(dateRangePosition(trigger.current.getBoundingClientRect(),{width:viewport?.width || window.innerWidth,height:viewport?.height || window.innerHeight,left:viewport?.offsetLeft || 0,top:viewport?.offsetTop || 0},panel.current?.getBoundingClientRect().height,360));};
  const outside=event=>{if(!trigger.current?.contains(event.target) && !panel.current?.contains(event.target) && !event.target.closest?.('.modern-filter-popup'))setOpen(false);};
  const escape=event=>{if(event.key==='Escape'){event.preventDefault();close();}};
  reposition();panel.current?.querySelector('button')?.focus();
  const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(reposition);if(panel.current)observer?.observe(panel.current);
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);window.addEventListener('resize',reposition);window.addEventListener('scroll',reposition,true);
  return()=>{observer?.disconnect();document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape);window.removeEventListener('resize',reposition);window.removeEventListener('scroll',reposition,true);};
 },[open]);
 return <><button ref={trigger} type="button" className="invoice-filters-trigger" aria-label="Invoice filters" aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} data-active={count>0} onClick={()=>setOpen(value=>!value)}><SlidersHorizontal size={15}/>Filters{count>0 && <span className="invoice-filter-count">{count}</span>}<ChevronDown size={13} className="invoice-filters-chevron"/></button>
 {open && createPortal(<section ref={panel} id={id} role="dialog" aria-label="Invoice filters panel" className="invoice-filter-panel" style={position}>
  <div className="invoice-filter-grid">{filters.map(filter=><div key={filter.key} className="invoice-filter-group"><label htmlFor={`${id}-${filter.key}`}>{filter.label}</label><FilterSelect id={`${id}-${filter.key}`} aria-label={filter.ariaLabel} value={filter.value} onChange={event=>filter.onChange(event.target.value)} searchable={false}>{filter.options.map(([value,label])=><option key={value} value={value}>{label}</option>)}</FilterSelect></div>)}</div>
  <footer><button type="button" className="invoice-filter-clear" onClick={onClearAll}>Clear All</button><button type="button" className="erp-button erp-button-primary" onClick={close}>Done</button></footer>
 </section>,document.body)}</>;

}

export function InvoiceFilterTags({filters,extraFilters=[],onClearAll}){
 const active=[...filters.filter(filter=>filter.value!=='ALL').map(filter=>({key:filter.key,label:`${filter.label}: ${filter.options.find(([value])=>value===filter.value)?.[1] || filter.value}`,remove:()=>filter.onChange('ALL')})),...extraFilters];
 if(!active.length)return null;
 return <div className="invoice-active-filters" aria-label="Active invoice filters">{active.map(filter=><button key={filter.key} type="button" className="invoice-filter-tag" aria-label={`Remove ${filter.label} filter`} onClick={filter.remove}>{filter.label}<X size={13}/></button>)}<button type="button" className="invoice-filter-clear" onClick={onClearAll}>Clear All</button></div>;
}
