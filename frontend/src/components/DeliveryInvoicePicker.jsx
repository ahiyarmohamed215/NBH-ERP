import StatusBadge from './StatusBadge';
import React,{useState} from 'react';
import {Plus,Trash2,Zap,RotateCcw} from 'lucide-react';
import SearchBar from './SearchBar';
import SalesTableEmptyState from './SalesTableEmptyState';
import {RemovalDialog} from '../hooks/usePurchaseItemRemoval';
import {invoiceAccountSummary} from '../utils/invoiceAccountSummary';

const invoicePreviousOutstanding = (invoice) => {
  const direct = Number(invoice?.previousOutstandingBalance || 0);
  if (direct > 0) return direct;
  return (invoice?.carriedOutstandings || []).reduce((sum, entry) => sum + Number(entry?.amount ?? entry?.currentRemaining ?? 0), 0);
};

const invoicePreviousAdvance = (invoice) => {
  const direct = Number(invoice?.previousAdvanceBalance || 0) || Number(invoice?.advanceAppliedAmount || 0);
  if (direct > 0) return direct;
  return (invoice?.carriedAdvances || []).reduce((sum, entry) => sum + Number(entry?.amount ?? entry?.currentRemaining ?? 0), 0);
};

const invoicePayableTotal = (invoice) => {
  const prevOut = invoicePreviousOutstanding(invoice);
  const prevAdv = invoicePreviousAdvance(invoice);
  const net = Number(invoice?.netTotal || 0);
  const apiTotalToPay = Number(invoice?.totalAmountToPay ?? 0);
  if (prevOut <= 0 && prevAdv <= 0 && (invoice?.totalAmountToPay == null || apiTotalToPay === net)) return net;
  if (invoice?.totalAmountToPay != null && prevOut <= 0 && prevAdv <= 0) return apiTotalToPay;
  return invoiceAccountSummary({
    ...invoice,
    previousOutstandingBalance: prevOut || invoice?.previousOutstandingBalance,
    previousAdvanceBalance: Number(invoice?.previousAdvanceBalance || 0) || prevAdv,
  }).totalToPay;
};

export function PickerSearchAddBar({
  items=[],
  matchesItem,
  formatSelected,
  renderLeft,
  renderRight,
  onAddItem,
  placeholder,
  ariaLabel,
  listboxAriaLabel='Search results',
  addAriaLabel='Add to table',
  addLabel='Add',
  emptyText='No matching records found.',
  disabled=false,
  autoFocus=false,
  trailingActions=null,
  bottomContent=null,
  className='',
}) {
 const [query,setQuery]=useState(''),[selectedItem,setSelectedItem]=useState(null),[open,setOpen]=useState(false),[active,setActive]=useState(0);
 const stagedItem=selectedItem && items.some(item=>String(item.id)===String(selectedItem.id)) ? selectedItem : null;
 const available=items.filter(item=>matchesItem(item,stagedItem ? '' : query));
 const selectOption=item=>{
  if(!item || disabled)return;
  setSelectedItem(item);
  setQuery(formatSelected(item));
  setOpen(false);
  setActive(0);
 };
 const commitAdd=()=>{
  if(!stagedItem || disabled)return;
  onAddItem?.(stagedItem);
  setSelectedItem(null);
  setQuery('');
  setOpen(false);
  setActive(0);
 };
 return (
  <div className={`delivery-group-picker ${className}`.trim()}>
   <div className="delivery-group-picker-controls">
    <div className="delivery-search-anchor" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}>
     <SearchBar
      value={query}
      autoFocus={autoFocus}
      onFocus={()=>setOpen(true)}
      onClick={()=>setOpen(true)}
      onChange={event=>{setQuery(event.target.value);setSelectedItem(null);setOpen(true);setActive(0);}}
      onClear={()=>{setQuery('');setSelectedItem(null);setOpen(false);setActive(0);}}
      placeholder={placeholder}
      ariaLabel={ariaLabel}
      disabled={disabled}
      style={{minWidth:0}}
      onKeyDown={event=>{
       if(event.key==='Escape')setOpen(false);
       if(event.key==='ArrowDown'){event.preventDefault();setOpen(true);setActive(index=>Math.min(available.length-1,index+1));}
       if(event.key==='ArrowUp'){event.preventDefault();setActive(index=>Math.max(0,index-1));}
       if(event.key==='Enter'){
        event.preventDefault();
        if(open && available[active])selectOption(available[active]);
        else if(stagedItem)commitAdd();
       }
      }}
     />
     {open && <div className="purchase-product-results delivery-group-picker-results" role="listbox" aria-label={listboxAriaLabel}>{available.slice(0,40).map((item,index)=><button type="button" role="option" key={item.id} aria-selected={stagedItem ? String(stagedItem.id)===String(item.id) : active===index} onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>setActive(index)} onClick={()=>selectOption(item)}><span>{renderLeft(item)}</span><span>{renderRight(item)}</span></button>)}{!available.length && <p>{emptyText}</p>}</div>}
    </div>
    <button type="button" className="erp-button erp-button-primary delivery-add-table-button" aria-label={addAriaLabel} disabled={disabled || !stagedItem} onClick={commitAdd}><Plus size={15}/>{addLabel}</button>
    {trailingActions}
   </div>
   {bottomContent}
  </div>
 );
}

export default function DeliveryInvoicePicker({
  invoices=[],
  picked=[],
  onAdd,
  onRemove,
  onView,
  busy=false,
  pickup=false,
  onUrgent,
  onRejectedReturns,
  rejectedReturnCount=0,
  rejectedReturnValue=0,
  availableRejectedCount=0,
  urgentCount=0,
  urgentValue=0,
  specialInvoiceIds=[]
}) {
 const [removing,setRemoving]=useState(null);
 const matches=(invoice,text)=>[invoice.invoiceNumber,invoice.customerName,invoice.customerCode,invoice.customerAddress,invoice.address].some(value=>String(value || '').toLowerCase().includes(text.trim().toLowerCase()));
 const unpicked=invoices.filter(invoice=>!picked.some(row=>String(row.id)===String(invoice.id)));
 const rows=picked;
 const fmtMoney=val=>Number(val || 0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});
 return <>
  <PickerSearchAddBar
   items={unpicked}
   matchesItem={matches}
   formatSelected={invoice=>[invoice.invoiceNumber,invoice.customerName].filter(Boolean).join(' — ')}
   renderLeft={invoice=><><strong className="delivery-picker-result-code">{invoice.invoiceNumber}</strong><small>{invoice.invoiceDate || '—'}</small></>}
   renderRight={invoice=><><strong>{invoice.customerName || '—'}</strong><small>{invoice.customerAddress || invoice.address || '—'}</small></>}
   onAddItem={invoice=>onAdd?.(invoice)}
   placeholder="Search invoice"
   ariaLabel={pickup?'Search invoice for pickup':'Search delivery invoices'}
   listboxAriaLabel="Invoice search results"
   addAriaLabel="Add to table"
   emptyText={pickup ? 'No matching invoices remain to add.' : (invoices.length ? 'No matching route invoices remain to add.' : 'Select a route to load its invoices.')}
   disabled={busy}
   trailingActions={!pickup && <>
    <button type="button" className="erp-button delivery-urgent-button" aria-label="Urgent Invoices" disabled={busy} onClick={onUrgent}>Urgent Invoices</button>
    {onRejectedReturns && <button type="button" className="erp-button delivery-rejected-return-button" aria-label="Rejected Sales Return" disabled={busy} onClick={onRejectedReturns}>Rejected Sales Return</button>}
   </>}
   bottomContent={!pickup && (urgentCount > 0 || rejectedReturnCount > 0) && (
    <div className="delivery-added-status-labels" aria-label="Added special items labels">
     {urgentCount > 0 && (
      <span className="delivery-added-status-label tone-amber" aria-label="Urgent Invoices added label">
       <Zap size={12}/>
       <span>Urgent Invoices added: <strong>{urgentCount}</strong> invoice{urgentCount===1?'':'s'} · <strong>LKR {fmtMoney(urgentValue)}</strong></span>
      </span>
     )}
     {onRejectedReturns && rejectedReturnCount > 0 && (
      <span className="delivery-added-status-label tone-rose" aria-label="Rejected Sales Return added label">
       <RotateCcw size={12}/>
       <span>Rejected Sales Return added: <strong>{rejectedReturnCount}</strong> return{rejectedReturnCount===1?'':'s'} · <strong>LKR {fmtMoney(rejectedReturnValue)}</strong></span>
      </span>
     )}
    </div>
   )}
  />
  <div className="grn-table-scroll erp-table-scroll erp-table-frame delivery-group-table"><table className={`glass-table erp-table${!rows.length?' sales-table-is-empty':''}`} style={{margin:0,minWidth:'600px',width:'100%'}}><thead><tr><th className="erp-table-heading">Invoice Number</th><th className="erp-table-heading">Customer / Address</th><th className="erp-table-heading">Date</th><th className="grn-number erp-table-heading">Total to Pay (LKR)</th><th className="grn-number erp-table-heading erp-table-actions">Actions</th></tr></thead><tbody>{rows.map(invoice=>{const prevOut=invoicePreviousOutstanding(invoice);const prevAdv=invoicePreviousAdvance(invoice);const payable=invoicePayableTotal(invoice);const fmt=v=>v.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2});return <tr key={invoice.id} tabIndex={0} onClick={()=>onView(invoice)} onKeyDown={event=>{if(event.target===event.currentTarget && ['Enter',' '].includes(event.key)){event.preventDefault();onView(invoice);}}}><td className="erp-table-cell" style={{whiteSpace:'nowrap'}}><button type="button" className="delivery-invoice-products-link grn-product-code" aria-label={`View invoice ${invoice.invoiceNumber}`} onClick={event=>{event.stopPropagation();onView(invoice);}}>{invoice.invoiceNumber}</button></td><td className="erp-table-cell"><strong className="allocation-list-name">{invoice.customerName}</strong><small>{[invoice.customerCode,invoice.customerAddress || invoice.address].filter(Boolean).join(' · ') || '—'}</small></td><td className="erp-table-cell erp-table-date" style={{whiteSpace:'nowrap'}}>{invoice.invoiceDate || '—'}</td><td className="grn-number erp-table-cell"><div>{fmt(payable)}</div>{prevOut>0 && <small style={{display:'block',fontSize:'11px',fontWeight:500,color:'#b45309'}}>+ Outst: LKR {fmt(prevOut)}</small>}{prevAdv>0 && <small style={{display:'block',fontSize:'11px',fontWeight:500,color:'#15803d'}}>− Adv: LKR {fmt(prevAdv)}</small>}</td><td className="grn-number erp-table-cell erp-table-actions"><div className="grn-row-actions"><button type="button" className="erp-table-icon-action" data-tone="danger" disabled={busy} aria-label={`Remove invoice ${invoice.invoiceNumber} from ${pickup?'pickup':'delivery'}`} onClick={event=>{event.stopPropagation();setRemoving(invoice);}}><Trash2 size={14}/></button></div></td></tr>;})}{!rows.length && <SalesTableEmptyState colSpan={5} title="No invoices added" description="Search above and select an invoice or click Add."/>}</tbody></table></div>
  {removing && <RemovalDialog item={{...removing,name:removing.invoiceNumber}} title="Remove invoice?" description="Remove this invoice from the selected invoices?" confirmLabel="Remove invoice" onClose={()=>setRemoving(null)} onConfirm={()=>{onRemove(removing.id);setRemoving(null);}}/>}
 </>;
}
