import React,{useState} from 'react';
import {AlertTriangle,CheckCircle,RotateCw,ArrowRight,X} from 'lucide-react';
import FilterSelect from './FilterSelect';
import StatusBadge from './StatusBadge';
import './SupplierStatusDialog.css';
import './PurchasingAppearance.css';

const statusLabel=value=>String(value || '').toLowerCase().replaceAll('_',' ').replace(/\b\w/g,letter=>letter.toUpperCase());
export default function PurchasingStatusDialog({pending,reason,onReasonChange,busy,onClose,onConfirm,confirmation,title:customTitle,confirmLabel,closeLabel,reasonPlaceholder,targetOptions,onTargetChange,zIndex = 2000,maxReasonLength = 1000,serverError,children,disableConfirm = false}) {
  const [touched,setTouched]=useState(false);
  const supplier=pending.type==='Supplier';
  const toneStatus = String((pending.type === 'Vehicle' ? pending.current : pending.target) || pending.current || pending.target || '').toUpperCase();
  let toneClass = 'purchasing-status-neutral';
  let Icon = RotateCw;

  if (['AVAILABLE', 'ACTIVE', 'PROCESSED', 'TRANSFERRED', 'INFORM_TO_ORDER'].includes(toneStatus)) {
    toneClass = 'supplier-status-available';
    Icon = CheckCircle;
  } else if (toneStatus === 'IN_SERVICE') {
    toneClass = 'supplier-status-service';
    Icon = RotateCw;
  } else if (['IN_GARAGE', 'MAINTENANCE', 'PENDING'].includes(toneStatus)) {
    toneClass = 'supplier-status-garage';
    Icon = AlertTriangle;
  } else if (toneStatus === 'DRAFT') {
    toneClass = 'supplier-status-draft';
    Icon = RotateCw;
  } else if (['INACTIVE', 'CANCELLED'].includes(toneStatus)) {
    toneClass = 'supplier-status-deactivate';
    Icon = AlertTriangle;
  }

  const error=!reason.trim()?'Enter a reason for this status change.':reason.trim().length>maxReasonLength?`Reason must be ${maxReasonLength} characters or fewer.`:'';
  const title=customTitle || (supplier?`${pending.target==='INACTIVE'?'Deactivate':'Activate'} supplier`:`Change ${pending.type} status`);
  const backdropZIndex = zIndex || 2000;
  return <div className="modal-backdrop purchasing-no-shadows purchasing-status-backdrop" style={{padding:12,zIndex:backdropZIndex}} onClick={(e)=>{if(e.target===e.currentTarget && !busy){setTouched(false);onClose();}}}>
    <div className={`glass-modal supplier-status-dialog ${toneClass}`} data-record-type={pending.type} role="dialog" aria-modal="true" aria-label={`Change ${pending.type} status`} onClick={(e)=>e.stopPropagation()}>
      <header><div className="purchasing-status-symbol"><Icon size={19}/></div><h3>{title}</h3><button type="button" aria-label="Close status change" disabled={busy} onClick={()=>{setTouched(false);onClose();}}><X size={18}/></button></header>
      <div className="purchasing-status-body">
        <div className="supplier-status-summary">
          <div className="purchasing-status-record"><small>{pending.type==='Vehicle'?'Plate number':supplier?'Supplier':pending.type==='Role'?'Role name':pending.type==='Employee'?'Employee name':pending.type==='Customer'?'Customer name':pending.type==='Customer Group'?'Group name':pending.type==='Customer Range'?'Range':pending.type==='Range Tier'?'Range tier':`${pending.type} number`}</small><strong>{pending.number}</strong></div>
          <div className="purchasing-status-transition" aria-label="Status transition">
            <div><small>Current status</small><StatusBadge status={pending.current}/></div>
            <ArrowRight size={16} aria-hidden="true"/>
            <div>
              <small>New status</small>
              {targetOptions && onTargetChange ? (
                <FilterSelect
                  variant="field"
                  aria-label="New status"
                  value={pending.target}
                  disabled={busy}
                  onChange={event=>onTargetChange(event.target.value)}
                  style={{ minWidth: 150 }}
                  popupStyle={{ zIndex: Number(backdropZIndex) + 1 }}
                >
                  {targetOptions.map(opt=>{
                    const val=typeof opt==='string'?opt:opt.value;
                    const lbl=typeof opt==='string'?statusLabel(opt):opt.label;
                    return <option key={val} value={val}>{lbl}</option>;
                  })}
                </FilterSelect>
              ) : (
                <StatusBadge status={pending.target}/>
              )}
            </div>
          </div>
        </div>
        <p className="purchasing-status-description">{pending.description || 'Enter the reason for this change. It will be recorded in the audit log.'}</p>
        {children}
        <label className="purchasing-status-reason"><span>Reason / remarks <span className="purchasing-status-required">*</span></span><textarea className="erp-field" autoFocus aria-label="Status change reason" aria-invalid={Boolean(touched && error)} maxLength={maxReasonLength} rows={3} value={reason} disabled={busy} onChange={event=>{setTouched(true);onReasonChange(event.target.value);}} placeholder={reasonPlaceholder || 'Explain why this status needs to change...'}/>{touched && error && <small className="purchasing-status-error">{error}</small>}</label>
        {serverError && <p role="alert" className="purchasing-status-error">{serverError}</p>}
        {confirmation && <label className="purchasing-status-confirmation"><input type="checkbox" checked={confirmation.checked} disabled={busy} onChange={event=>confirmation.onChange(event.target.checked)}/><span>{confirmation.label}</span></label>}
      </div>
      <footer><button type="button" className="btn btn-glass erp-button" disabled={busy} onClick={()=>{setTouched(false);onClose();}}>{closeLabel || (supplier?'Close':'Back')}</button><button type="button" className="supplier-status-confirm" aria-label={confirmLabel || 'Confirm status change'} disabled={busy || Boolean(error) || (confirmation && !confirmation.checked) || disableConfirm} onClick={onConfirm}>{busy?'Updating...':confirmLabel || (supplier?`Confirm ${pending.target==='INACTIVE'?'Deactivation':'Activation'}`:'Confirm status change')}</button></footer>
    </div>
  </div>;
}
