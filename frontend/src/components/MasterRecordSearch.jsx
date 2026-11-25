import React,{useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Search,ChevronDown,X,Check} from 'lucide-react';
import {dateRangePosition} from './DateRangePicker';
import './MasterRecordSearch.css';

export default function MasterRecordSearch({label,name,options=[],value,onChange,disabled=false,invalid=false}) {
 const id=useId(),root=useRef(null),input=useRef(null),popup=useRef(null);
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[active,setActive]=useState(0),[position,setPosition]=useState({});
 const selected=options.find(item=>String(item.id)===String(value));
 const code=item=>item.code || item.brandCode || item.categoryCode || '';
 const matches=options.filter(item=>`${item.name} ${code(item)}`.toLowerCase().includes(query.trim().toLowerCase()));
 const choose=item=>{if(!item)return;onChange(item.id);setQuery('');setOpen(false);input.current?.focus();};
 useLayoutEffect(()=>{
  if(!open)return;
  const reposition=()=>{if(root.current)setPosition(dateRangePosition(root.current.getBoundingClientRect(),{width:window.innerWidth,height:window.innerHeight,left:0,top:0},300,root.current.offsetWidth || 300));};
  const outside=event=>{if(!root.current?.contains(event.target)&&!popup.current?.contains(event.target))setOpen(false);};
  reposition();document.addEventListener('pointerdown',outside);window.addEventListener('resize',reposition);window.addEventListener('scroll',reposition,true);
  return()=>{document.removeEventListener('pointerdown',outside);window.removeEventListener('resize',reposition);window.removeEventListener('scroll',reposition,true);};
 },[open]);
 useLayoutEffect(()=>{popup.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({block:'nearest'});},[active,open]);
 return <>
  <div className="master-record-search" ref={root}>
   <Search size={16} aria-hidden="true"/>
   <input ref={input} name={name} className="erp-field" role="combobox" aria-label={label} aria-autocomplete="list" aria-haspopup="listbox" aria-expanded={open} aria-controls={id} aria-invalid={invalid || undefined} aria-activedescendant={open && matches[active] ? `${id}-${active}` : undefined} autoComplete="off" disabled={disabled} placeholder={`Search ${label.toLowerCase()} by name or code...`} value={open?query:selected?.name || query}
    onFocus={()=>{setQuery('');setActive(0);setOpen(true);}} onClick={()=>setOpen(true)}
    onChange={event=>{setQuery(event.target.value);if(value)onChange('');setActive(0);setOpen(true);}}
    onKeyDown={event=>{
     if(event.key==='ArrowDown'||event.key==='ArrowUp'){event.preventDefault();if(!open){setOpen(true);setActive(0);}else setActive(index=>Math.max(0,Math.min(matches.length-1,index+(event.key==='ArrowDown'?1:-1))));}
     if(event.key==='Enter'&&open){event.preventDefault();choose(matches[active]);}
     if(event.key==='Escape'&&open){event.preventDefault();event.stopPropagation();setOpen(false);setQuery('');}
     if(event.key==='Tab')setOpen(false);
    }}/>
   {(value || query) && <button type="button" disabled={disabled} aria-label={`Clear ${label.toLowerCase()}`} onMouseDown={event=>event.preventDefault()} onClick={()=>{onChange('');setQuery('');setActive(0);setOpen(true);input.current?.focus();}}><X size={14}/></button>}
   <button type="button" disabled={disabled} aria-label={`Show ${label.toLowerCase()} options`} aria-expanded={open} onMouseDown={event=>event.preventDefault()} onClick={()=>{if(open)setOpen(false);else{input.current?.focus();setQuery('');setActive(0);setOpen(true);}}}><ChevronDown size={14}/></button>
  </div>
  <select className="modern-select-native" name={name} aria-hidden="true" tabIndex={-1} value={value || ''} disabled={disabled} onChange={event=>onChange(event.target.value)}><option value="">Select {label.toLowerCase()}</option>{options.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select>
  {open && createPortal(<div ref={popup} className="master-record-options purchasing-no-shadows" data-field={name} style={position} id={id} role="listbox" aria-label={`${label} options`}>
   {matches.map((item,index)=><button key={item.id} type="button" role="option" id={`${id}-${index}`} aria-selected={String(item.id)===String(value)} data-active={active===index} onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>setActive(index)} onClick={()=>choose(item)}><span className="master-record-option-name">{item.name}</span><span className="master-record-option-code">{code(item)}</span>{String(item.id)===String(value)&&<Check size={14} aria-hidden="true"/>}</button>)}
   {!matches.length&&<p>No matching {label.toLowerCase()} found.</p>}
  </div>,document.body)}
 </>;
}
