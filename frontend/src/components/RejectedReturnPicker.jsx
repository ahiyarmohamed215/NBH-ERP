import React,{useEffect,useRef,useState} from 'react';
import {Search,X,RotateCcw,PackageCheck} from 'lucide-react';
import {deliveryApi} from '../api/apiClient';
import './RejectedReturnPicker.css';
export default function RejectedReturnPicker({invoiceIds,selectedIds,onChange,disabled}) {
 const [records,setRecords]=useState([]),[open,setOpen]=useState(false),[query,setQuery]=useState(''),[loading,setLoading]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 const current=useRef();current.current={selectedIds,onChange};
 const key=[...invoiceIds].map(Number).sort((a,b)=>a-b).join(',');
 useEffect(()=>{let alive=true;setRecords([]);setError('');
  if(!key){current.current.onChange([]);return;}
  setLoading(true);
  deliveryApi.getPendingRejectedReturns(key.split(',').map(Number)).then(response=>{if(!alive)return;const items=response.data?.data || response.data || [];setRecords(items);current.current.onChange(current.current.selectedIds.filter(id=>items.some(r=>String(r.id)===String(id))));}).catch(()=>{if(alive)setError('Could not check rejected returns. Retry to add them.');}).finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;};
 },[key,retry]);
 const selected=records.filter(r=>selectedIds.some(id=>String(id)===String(r.id)));
 const visible=records.filter(r=>[r.returnNumber,r.customerName,r.customerCode,r.invoiceNumber,...r.items.map(i=>i.productName)].join(' ').toLowerCase().includes(query.toLowerCase()));
 const toggle=id=>onChange(selectedIds.some(value=>String(value)===String(id))?selectedIds.filter(value=>String(value)!==String(id)):[...selectedIds,id]);
 return <section className="rejected-return-picker" aria-label="Rejected returns to send back">
  <div className="rejected-return-toolbar"><div><strong>Return rejected goods</strong><small>Send goods back with this customer's delivery. No stock or credit changes.</small></div><button type="button" className="btn btn-glass erp-button" disabled={disabled || !key || loading} onClick={()=>setOpen(value=>!value)} aria-expanded={open}><PackageCheck size={16}/>{loading?'Checking…':'Add Rejected Returns'} <span className="rejected-return-count">{records.length}</span></button></div>
  {error && <div className="rejected-return-error" role="alert"><span className="erp-status-badge erp-status-inactive">{error}</span><button type="button" className="btn btn-glass erp-button" onClick={()=>setRetry(value=>value+1)}><RotateCcw size={14}/>Retry</button></div>}
  {open && <div className="rejected-return-options"><label className="rejected-return-search"><Search size={16}/><input className="erp-field" placeholder="Search customer, SR, invoice or product" aria-label="Search rejected returns" value={query} onChange={event=>setQuery(event.target.value)}/><button type="button" className="erp-table-icon-action" aria-label="Close rejected returns" onClick={()=>setOpen(false)}><X size={16}/></button></label><div className="rejected-return-scroll"><table><thead><tr><th>Add</th><th>Customer / Sales Return</th><th>Original Invoice</th><th>Rejected goods</th></tr></thead><tbody>{visible.map(record=><tr key={record.id}><td><input type="checkbox" aria-label={`Add ${record.returnNumber}`} checked={selectedIds.some(id=>String(id)===String(record.id))} disabled={disabled} onChange={()=>toggle(record.id)}/></td><td><strong>{record.customerName}</strong><small>{record.customerCode} · {record.returnNumber}</small><small>Return date: {record.returnDate}</small></td><td><strong>{record.invoiceNumber}</strong><small>{record.invoiceDate}{record.invoiceCreatedAt && ` · ${record.invoiceCreatedAt.slice(11,16)}`}</small></td><td>{record.items.map(item=><div key={item.id}><strong>{item.productName} · {item.quantity}</strong><small>{item.productSku} · {item.reason}</small></div>)}</td></tr>)}</tbody></table>{!visible.length && !loading && <p>No pending rejected returns for the selected invoice customers.</p>}</div></div>}
  {Boolean(selected.length) && <div className="rejected-return-selected"><strong>{selected.length} sales return{selected.length===1?'':'s'} added for hand-back</strong>{selected.map(record=><div key={record.id}><span>{record.customerName} · {record.returnNumber} · {record.invoiceNumber}</span><button type="button" className="erp-table-icon-action" disabled={disabled} aria-label={`Remove ${record.returnNumber}`} onClick={()=>toggle(record.id)}><X size={14}/></button></div>)}</div>}
 </section>;
}
