import React,{useRef} from 'react';
import {Search,X,Printer,RefreshCw,Edit2,Trash2} from 'lucide-react';
import StatusBadge from './StatusBadge';
import {printCurrentDirectory,printDirectoryRow} from '../utils/printDirectory';
import SalesTableEmptyState from './SalesTableEmptyState';

export default function DeliveryDirectory({className='',title,rows,columns,query,onQuery,loading,onRefresh,filters,toolbarActions,emptyState,onView,onEdit,onPrint,onDelete,canEdit=false}) {
 const ref=useRef(null);
 const recordName=row=>row.vehicleNumber || row.name || (title==='Vehicles' && row.status==='DRAFT'?`Vehicle draft #${row.id}`:title);
 const defaultEmptyState = (
   <SalesTableEmptyState
     colSpan={columns.length + 1}
     title={query || rows?.length ? `No ${title} Match Your Filters` : `No ${title} Found`}
     description={
       query
         ? `Try a different search or clear the filters to see more ${title.toLowerCase()}.`
         : title === 'Vehicles'
         ? 'Click + New Vehicle to add a vehicle to the delivery fleet.'
         : title === 'Routes'
         ? 'Click + New Route to create a customer delivery route.'
         : 'Scheduled trips and completed deliveries will appear here.'
     }
   />
 );

 return <section ref={ref} className={`delivery-directory ${className}`}><div className="delivery-list-toolbar inventory-toolbar"><div className="delivery-search"><Search size={16}/><input className="erp-field" type="search" aria-label={`Search ${title}`} placeholder={`Search ${title.toLowerCase()}...`} value={query} onChange={event=>onQuery(event.target.value)}/>{query && <button type="button" aria-label="Clear search" onClick={()=>onQuery('')}><X size={14}/></button>}</div>{toolbarActions}{filters}<button type="button" className="delivery-toolbar-icon" title={`Print ${title}`} aria-label={`Print ${title}`} onClick={()=>printCurrentDirectory(ref.current,title)}><Printer size={15}/></button><button type="button" className="delivery-toolbar-icon" title={`Refresh ${title}`} aria-label={`Refresh ${title}`} disabled={loading} onClick={onRefresh}><RefreshCw size={15} className={loading?'animate-spin':undefined}/></button></div><div className="allocation-list-table erp-table-frame"><div className="allocation-list-scroll erp-table-scroll"><table className={`erp-table${!loading && !rows.length?' sales-table-is-empty':''}`} aria-label={title} style={{minWidth:columns.length>6?1000:760}}><thead><tr>{columns.map(column=><th className={`erp-table-heading${column.numeric?' erp-table-number':''}${column.className?' '+column.className:''}`} key={column.label} style={column.numeric?{textAlign:'right'}:undefined}>{column.label}</th>)}<th className="allocation-list-actions erp-table-heading erp-table-actions" style={{textAlign:'right'}}>Actions</th></tr></thead><tbody>{loading?<tr><td colSpan={columns.length+1} className="allocation-list-empty erp-table-cell" style={{textAlign:'center',padding:'40px',color:'#64748b'}}>Loading {title.toLowerCase()}...</td></tr>:!rows.length?(emptyState || defaultEmptyState):rows.map(row=><tr key={row.id} onClick={()=>onView?.(row)} title={`View ${title.toLowerCase()} details`}>{columns.map(column=><td className={`erp-table-cell${column.numeric?' erp-table-number':''}${column.className?' '+column.className:''}`} key={column.label} style={column.numeric?{textAlign:'right'}:undefined}>{column.render?column.render(row):column.status?<StatusBadge status={column.value(row)}/>:column.code?<strong className="allocation-list-code">{column.value(row) || '—'}</strong>:column.value(row) ?? '—'}</td>)}<td className="allocation-list-actions erp-table-cell erp-table-actions" style={{textAlign:'right'}} onClick={e=>e.stopPropagation()}><div className="allocation-list-row-actions">{(typeof canEdit === 'function' ? canEdit(row) : canEdit) && onEdit && <button className="erp-table-icon-action" type="button" title={`Edit ${title}`} aria-label={`Edit ${title}`} onClick={event=>{event.stopPropagation();onEdit(row);}}><Edit2 size={13}/></button>}<button className="erp-table-icon-action" type="button" title={`Print ${title} record`} aria-label={`Print ${title} record`} onClick={event=>{if(onPrint){event.stopPropagation();onPrint(row);}else printDirectoryRow(event,title);}}><Printer size={13}/></button>{canEdit && onDelete && <button className="erp-table-icon-action" data-tone="danger" type="button" title={`Delete ${recordName(row)}`} aria-label={`Delete ${recordName(row)}`} onClick={event=>{event.stopPropagation();onDelete(row);}}><Trash2 size={13}/></button>}</div></td></tr>)}</tbody></table></div></div></section>;
}
