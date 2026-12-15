import {useDataSync} from '../hooks/useDataSync';
import React,{useEffect,useMemo,useState,useRef} from 'react';
import {createPortal} from 'react-dom';
import {Trophy,Medal,ChevronLeft,ChevronRight,X} from 'lucide-react';
import {salesApi} from '../api/apiClient';
import {posMoney} from './PosRangeProgress';
import CustomerRangeBadge from './CustomerRangeBadge';
import MonthFilter,{currentBusinessMonth} from './MonthFilter';
import './PurchaseInspectionModal.css';
import './PosStaffPerformance.css';

export default function PosStaffPerformance({user,month:selectedMonth,fromDate='',toDate='',searchQuery='',refreshKey=0,showMonthFilter=true,onLoadingChange,onDataChange}) {
 const [localMonth,setMonth]=useState(currentBusinessMonth),[page,setPage]=useState(0),[data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[selected,setSelected]=useState(null);
 const month=selectedMonth || localMonth;
 const hasDateRange=Boolean(fromDate || toDate);
 const refreshRef=useRef(null),onLoadingRef=useRef(onLoadingChange),onDataRef=useRef(onDataChange),prevRangeKey=useRef('');
 onLoadingRef.current=onLoadingChange;onDataRef.current=onDataChange;
 useDataSync(()=>refreshRef.current?.(),['erp:sales_updated','erp:targets_updated'],[month,fromDate,toDate],['sales','targets','returns','customers','users']);
 useEffect(()=>{let alive=true,sequence=0;
  const rangeKey=hasDateRange?`range:${fromDate}:${toDate}`:`month:${month}`;
  const rangeChanged=prevRangeKey.current!==rangeKey;prevRangeKey.current=rangeKey;
  const load=async()=>{const request=++sequence;onLoadingRef.current?.(true);try{const params=hasDateRange?{...(fromDate?{fromDate}:{}),...(toDate?{toDate}:{})}:{month};const response=await salesApi.getPosStaffPerformance(params);if(alive && request===sequence){setData(response.data?.data || response.data);setError('');}}catch(e){if(alive && request===sequence)setError(e.response?.data?.message || 'Unable to load staff rankings.');}finally{if(alive && request===sequence){setLoading(false);onLoadingRef.current?.(false);}}};
  setLoading(true);if(rangeChanged){setData(null);setPage(0);setSelected(null);}refreshRef.current=load;load();return()=>{alive=false;refreshRef.current=null;};
 },[month,fromDate,toDate,hasDateRange,refreshKey]);
 useEffect(()=>{setPage(0);},[searchQuery]);
 const staff=useMemo(()=>data?.staff || [],[data]);
 const query=searchQuery.trim().toLowerCase();
 const filteredStaff=useMemo(()=>query?staff.filter(row=>`${row.fullName || ''} ${row.username || ''} #${row.rank}`.toLowerCase().includes(query)):staff,[staff,query]);
 useEffect(()=>{onDataRef.current?.({staff:filteredStaff,allStaff:staff,data});},[filteredStaff,staff,data]);
 const pages=Math.max(1,Math.ceil(filteredStaff.length/8)),current=Math.min(page,pages-1),visible=filteredStaff.slice(current*8,current*8+8);
 const person=staff.find(row=>row.username===selected);
 return <section className="pos-staff-performance" aria-busy={loading} aria-label="POS staff performance">
  {showMonthFilter && <div className="pos-performance-toolbar"><MonthFilter label="Performance month" value={month} onChange={setMonth}/></div>}
  {error?<p role="alert" className="pos-performance-error">{error}</p>:loading && !data?<p className="pos-performance-loading" role="status">Loading rankings...</p>:<>
   <div className="erp-table-frame erp-table-scroll pos-performance-table"><table className="erp-table"><thead><tr>{['Rank','Staff','Sales value','Total sales return','Total bills','Ranges achieved','Targets achieved'].map(label=><th key={label} className="erp-table-heading">{label}</th>)}</tr></thead><tbody>
    {visible.map(row=>{const goodReturn=Number(row.goodReturnAmount || 0),damagedReturn=Number(row.damagedReturnAmount || 0),salesReturn=Number(row.salesReturnAmount ?? (goodReturn+damagedReturn));return <tr key={row.username} data-current={row.username===user?.username} onClick={()=>setSelected(row.username)}>
     <td className="erp-table-cell"><span className={`pos-rank pos-rank-${row.rank<=3?row.rank:'other'}`}>{row.rank<=3 && <Medal size={14} aria-hidden="true"/>}#{row.rank}</span></td>
     <td className="erp-table-cell"><div className="pos-leader-name-line"><button type="button" className="pos-staff-name" aria-label={`View performance for ${row.fullName || row.username}`} onClick={()=>setSelected(row.username)}>{row.fullName || row.username}</button>{row.username===user?.username && <span className="pos-leader-you">You</span>}</div></td>
     <td className="erp-table-cell pos-performance-money">{posMoney(row.originalAmount)}</td>
     <td className="erp-table-cell pos-performance-money">{posMoney(salesReturn)}</td>
     <td className="erp-table-cell">{row.billCount || 0}</td><td className="erp-table-cell">{row.rangeMilestones || 0}</td><td className="erp-table-cell"><span className="pos-performance-achieved"><Trophy size={13}/>{row.targetAchievements?.length || 0}</span></td>
    </tr>;})}
    {!visible.length && <tr><td colSpan={7} className="erp-table-cell">{query?'No staff rankings match your search.':hasDateRange?'No staff rankings for the selected date range.':'No staff rankings for this month.'}</td></tr>}
   </tbody></table></div>
   {pages>1 && <nav className="pos-performance-pagination" aria-label="Ranking pages"><span>{current+1} of {pages}</span><div><button type="button" className="erp-table-icon-action" aria-label="Previous staff page" disabled={current===0} onClick={()=>setPage(current-1)}><ChevronLeft size={15}/></button><button type="button" className="erp-table-icon-action" aria-label="Next staff page" disabled={current===pages-1} onClick={()=>setPage(current+1)}><ChevronRight size={15}/></button></div></nav>}
  </>}
  {person && <StaffDetails person={person} staff={staff} month={month} fromDate={fromDate} toDate={toDate} onClose={()=>setSelected(null)}/>}
 </section>;
}
function formatPeriodLabel(month,fromDate,toDate){
 if(fromDate || toDate){
  const fmt=value=>new Date(`${value}T12:00:00`).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
  const start=fromDate || toDate,end=toDate || fromDate;
  return start===end?fmt(start):`${fmt(start)} – ${fmt(end)}`;
 }
 return new Date(`${month}-01T00:00:00`).toLocaleDateString('en-GB',{month:'long',year:'numeric'});
}
function StaffDetails({person,staff,month,fromDate,toDate,onClose}) {
 const dialog=useRef(null),close=useRef(onClose);close.current=onClose;
 useEffect(()=>{const previous=document.activeElement;dialog.current?.querySelector('button')?.focus();
  const key=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close.current();}if(event.key==='Tab'){event.preventDefault();dialog.current?.querySelector('button')?.focus();}};
  document.addEventListener('keydown',key,true);return()=>{document.removeEventListener('keydown',key,true);previous?.focus?.();};
 },[]);
 const value=Number(person.originalAmount || 0),leader=Number(staff[0]?.originalAmount || 0),ahead=staff.filter(row=>Number(row.originalAmount)>value).at(-1);
 const goodReturn=Number(person.goodReturnAmount || 0),damagedReturn=Number(person.damagedReturnAmount || 0),salesReturn=Number(person.salesReturnAmount ?? (goodReturn+damagedReturn));
 const gap=ahead?Number(ahead.originalAmount)-value:0;
 const percent=leader>0?Math.min(100,Math.round(value*100/leader)):0;
 const period=formatPeriodLabel(month,fromDate,toDate);
 return createPortal(<div className="modal-backdrop pos-staff-detail-backdrop" onClick={onClose}><section ref={dialog} role="dialog" aria-modal="true" aria-label="Staff performance details" className="purchase-inspection pos-staff-details" onClick={event=>event.stopPropagation()}>
  <header className="purchase-inspection-header"><div className="purchase-inspection-title"><span className={`pos-rank pos-rank-${person.rank<=3?person.rank:'other'}`}><Medal size={16}/>#{person.rank}</span><div><h2 className="erp-dialog-title">{person.fullName || person.username}</h2><p>{period}</p></div></div><button type="button" className="purchase-inspection-close" aria-label="Close staff performance" onClick={onClose}><X size={18}/></button></header>
  <div className="pos-staff-detail-body">
   <dl className="purchase-inspection-details-card pos-staff-metrics">{[['Sales value',posMoney(value)],['Total bills',person.billCount || 0],['Ranges achieved',person.rangeMilestones || 0],['Targets achieved',person.targetAchievements?.length || 0]].map(([label,total])=><div key={label}><dt>{label}</dt><dd>{total}</dd></div>)}</dl>
   <dl className="purchase-inspection-details-card pos-staff-return-metrics" aria-label="Staff sales returns">{[['Total sales return',posMoney(salesReturn)],['Good return',posMoney(goodReturn)],['Damaged return',posMoney(damagedReturn)]].map(([label,total])=><div key={label}><dt>{label}</dt><dd>{total}</dd></div>)}</dl>
   <div className="pos-staff-challenge"><strong>{!leader?'Make the first sale this month':ahead?`${posMoney(gap)} to match rank #${ahead.rank}`:'Leading this month'}</strong><div className="pos-staff-leader-meter" role="progressbar" aria-label="Sales compared with first place" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><span style={{width:`${percent}%`}}/></div><span>{percent}% of the leading sales value</span></div>
   {Boolean(person.customerRanges?.length) && <div className="pos-staff-range-summary"><span>Ranges from own bills</span><div>{person.customerRanges.map(range=><span key={range.name}><CustomerRangeBadge name={range.name}/><strong>{range.customers}</strong></span>)}</div></div>}
  </div>
 </section></div>,document.body);
}
