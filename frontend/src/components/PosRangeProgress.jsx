import React,{useState,useEffect,useRef} from 'react';
import {createPortal} from 'react-dom';
import RangeCalculationDetails from './RangeCalculationDetails';
import FilterSelect from './FilterSelect';
import CustomerRangeBadge from './CustomerRangeBadge';
import MonthFilter,{currentBusinessMonth} from './MonthFilter';
import {salesApi} from '../api/apiClient';
import './PurchaseInspectionModal.css';
import './PosRangeProgress.css';
import {X,Trophy,Target,CheckCircle2,LockKeyhole,RotateCcw,ArrowRight} from 'lucide-react';
export const posMoney=value=>`Rs. ${Number(value || 0).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`;
const bounded=value=>Math.max(0,Math.min(100,Number(value)||0));
export function RangeMeter({milestone,label}) {
 if(!milestone)return null;
 const confirmed=bounded(milestone.completedPercent),bill=Math.min(100-confirmed,bounded(milestone.billPercent));
 return <div className="pos-meter" role="progressbar" aria-label={label || milestone.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={confirmed+bill} aria-valuetext={`${posMoney(milestone.projectedAmount)} of ${posMoney(milestone.goal)}`}>
  <span style={{width:`${confirmed}%`}}/><span className="pos-meter-bill" style={{width:`${bill}%`}}/>
 </div>;
}
function AchievementStep({value,next,range}) {
 const amount=Number(value.completedAmount || 0),goal=Number(value.goal || 0),remaining=Math.max(0,goal-amount),achieved=remaining===0;
 const state=achieved?'achieved':next?'next':'upcoming',Icon=achieved?(goal>0?Trophy:CheckCircle2):next?Target:LockKeyhole;
 const percent=goal<=0?100:bounded(amount*100/goal);
 return <li className="pos-range-step" data-state={state} aria-current={next?'step':undefined}>
  <Icon size={18} aria-hidden="true"/>
  <div className="pos-range-step-content"><div className="pos-range-step-title">{range?<CustomerRangeBadge name={value.name}/>:<strong>{value.name}</strong>}<span>{achieved?'Achieved':next?'Next goal':'Upcoming'}</span></div>
   <small>{goal===0?'Starting range':`Goal ${posMoney(goal)}`}{next && <b> · {posMoney(remaining)} to go</b>}</small>
   <RangeMeter milestone={{...value,projectedAmount:amount,completedPercent:percent,billPercent:0}} label={value.name}/>
   {value.reward && <small className="pos-range-reward">Reward: {value.reward}</small>}
  </div>
 </li>;
}
export default function PosRangeProgress({customer,progress:baseProgress,loading:baseLoading,initialMonth,baseError,onRetryBase,loadMonthProgress,onClose,showSearch=true}) {
 const [scope,setScope]=useState('MONTH');
 const baseMonth=baseProgress?.periodStart?.slice(0,7) || initialMonth || currentBusinessMonth();
 const [month,setMonth]=useState(baseMonth),[historical,setHistorical]=useState(null),[monthLoading,setMonthLoading]=useState(false),[monthError,setMonthError]=useState(''),[retry,setRetry]=useState(0);
 const loadMonthRef=useRef(loadMonthProgress);loadMonthRef.current=loadMonthProgress;
 const progress=month===baseMonth?baseProgress:historical?.month===month?historical.data:null;
 const loading=month===baseMonth?baseLoading:monthLoading || (!progress && !monthError);
 useEffect(()=>{
  if(month===baseMonth)return;
  let alive=true;setMonthLoading(true);setMonthError('');
  const request=loadMonthRef.current?loadMonthRef.current(month):salesApi.getPosProgress({customerId:customer?.id,month}).then(response=>response.data?.data || response.data);
  Promise.resolve(request).then(data=>{if(alive)setHistorical({month,data});}).catch(()=>{if(alive)setMonthError('Could not load this month. Try again or choose another month.');}).finally(()=>{if(alive)setMonthLoading(false);});
  return()=>{alive=false;};
 },[month,baseMonth,customer?.id,retry]);
 const dialog=useRef(null),close=useRef(onClose);close.current=onClose;
 useEffect(()=>{
  const previous=document.activeElement;dialog.current?.querySelector('[aria-label="Close ranges"]')?.focus();
  const keydown=event=>{
   if(document.querySelector('.modern-filter-popup,.month-filter-popover'))return;
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close.current();}
   if(event.key==='Tab'){
    const controls=[...dialog.current.querySelectorAll('button:not(:disabled),input:not(:disabled),[tabindex="0"]')],first=controls[0],last=controls.at(-1);
    if(event.shiftKey && document.activeElement===first){event.preventDefault();last?.focus();}
    else if(!event.shiftKey && document.activeElement===last){event.preventDefault();first?.focus();}
   }
  };
  document.addEventListener('keydown',keydown,true);return()=>{document.removeEventListener('keydown',keydown,true);previous?.focus?.();};
 },[]);
 const campaign=scope==='MONTH'?null:progress?.targets?.[Number(scope)];
 const goals=[...(campaign?.milestones || progress?.ranges || [])].sort((a,b)=>Number(a.goal || 0)-Number(b.goal || 0));
 const calculation=campaign?.calculation || progress?.calculation;
 const amount=Number(calculation?.monthlyPurchases ?? progress?.monthlyPurchases ?? 0);
 const next=goals.find(value=>Number(value.completedAmount || 0)<Number(value.goal || 0));
 const achieved=goals.filter(value=>Number(value.goal)>0 && Number(value.completedAmount || 0)>=Number(value.goal));
 const currentName=campaign?achieved.at(-1)?.name:progress?.currentRangeName;
 const currentGoal=goals.find(value=>value.name===currentName);
 const earned=campaign?achieved.length>0:Boolean(currentName && (currentGoal?Number(currentGoal.goal)>0:!/^standard$|^range[ _]?0$/i.test(currentName)) && amount>0);
 const remaining=next?Math.max(0,Number(next.goal)-Number(next.completedAmount || 0)):0;
 const periodStart=campaign?.startDate || progress?.periodStart,periodEnd=campaign?([campaign.endDate,progress?.periodEnd].filter(Boolean).sort()[0]):progress?.periodEnd;
 const ready=!loading && Boolean(progress);
 return createPortal(<div className="modal-backdrop pos-range-backdrop" onClick={onClose}>
  <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby="pos-ranges-title" className="purchase-inspection pos-range-dialog" onClick={event=>event.stopPropagation()}>
   <header className="pos-range-header">
    <div className="pos-range-identity"><h2 id="pos-ranges-title" className="erp-dialog-title">Ranges & Targets</h2><p><strong>{customer?.name || 'Customer'}</strong>{customer?.customerCode && <span>{customer.customerCode}</span>}</p></div>
    <div className="pos-range-header-controls">
     {Boolean(progress?.targets?.length) && <FilterSelect aria-label="Progress calculation" value={campaign?scope:'MONTH'} onChange={event=>setScope(event.target.value)} disabled={Boolean(loading)}><option value="MONTH">Monthly ranges</option>{progress.targets.map((target,index)=><option key={index} value={String(index)}>{target.name}</option>)}</FilterSelect>}
     <MonthFilter label="Range month" value={month} onChange={value=>{setMonth(value);setScope('MONTH');setMonthError('');}}/>
     <button type="button" className="purchase-inspection-close" aria-label="Close ranges" onClick={onClose}><X size={19}/></button>
    </div>
   </header>
   {ready && <section className="pos-range-overview" aria-label="Range and target progress">
    <div className="pos-range-achievement" data-earned={earned} aria-label="Current achievement">
     <span className="pos-range-achievement-icon">{earned?<Trophy size={25} strokeWidth={1.7}/>:<Target size={25} strokeWidth={1.7}/>}</span>
     <div className="pos-range-achievement-main"><strong>{earned?`${currentName} achieved`:campaign?'Build toward your next reward':`Current range: ${currentName || 'Standard'}`}</strong><span>{campaign?campaign.name:'Monthly range'} · Net amount counted <b>{posMoney(amount)}</b></span></div>
     <div className="pos-range-next-goal">{next?<><span>Next: <b>{next.name}</b></span><strong>{posMoney(remaining)} to go <ArrowRight size={15}/></strong></>:<><span>{goals.length?'All configured goals reached':'Ranges and targets'}</span><strong>{goals.length?'Highest level achieved':'No goals configured'}</strong></>}</div>
    </div>
    {goals.length>0 && <ol className="pos-range-milestones" aria-label={campaign?'Target milestones':'Range milestones'} tabIndex={0}>{goals.map((value,index)=><AchievementStep key={`${value.name}-${index}`} value={value} range={!campaign} next={value===next}/>)}</ol>}
   </section>}
   <div className="pos-goal-body">
    {loading?<div className="pos-range-message" role="status"><RotateCcw size={22} className="animate-spin"/><strong>Loading this customer's progress…</strong></div>:!progress?<div className="pos-range-message" role="status"><Target size={28}/><p>{(month===baseMonth?baseError:monthError) || 'Progress is unavailable. Close and reopen to try again.'}</p>{(month===baseMonth?baseError:monthError) && <button type="button" className="erp-button" onClick={()=>month===baseMonth?onRetryBase?.():setRetry(value=>value+1)}>Try again</button>}</div>:<RangeCalculationDetails key={`${customer?.id}-${month}-${scope}`} calculation={calculation} periodStart={periodStart} periodEnd={periodEnd} showSearch={showSearch}/>}
   </div>
   {ready && <footer className="pos-range-footer"><span>{campaign?'Target period':'Range month'} <strong>{periodStart} — {periodEnd}</strong></span><span>Net amount counted <strong>{posMoney(amount)}</strong></span></footer>}
  </section>
 </div>,document.body);
}
