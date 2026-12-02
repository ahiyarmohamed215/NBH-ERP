import React, { useId, useState, useRef, useLayoutEffect } from 'react';
import {createPortal} from 'react-dom';
import {dateRangePosition} from './DateRangePicker';
import StatusBadge from './StatusBadge';
import './StaffSearch.css';
import { Search, X, Phone, UserRound, ChevronDown } from 'lucide-react';

export default function StaffSearch({ staff = [], value, onChange, disabled = false, label = 'Assign staff *', ariaLabel = 'Responsible staff', showDetails = true, showRoles = showDetails, loading = false, error = '', fieldError = '', onRetry, placeholder, portal = false, codePosition = 'left', getConflict }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const resultsId = useId();
  const root=useRef(null),popup=useRef(null);
  const [position,setPosition]=useState({});
  staff=staff.filter(member=>member.isActive!==false && member.active!==false && !member.deleted && !member.isDeleted && !['INACTIVE','DRAFT','DELETED','REJECTED'].includes(member.status) && (!member.approvalStatus || member.approvalStatus==='APPROVED'));
  const selected = staff.find(member => String(member.id) === String(value));
  const name = member => member.fullName || member.name || member.displayName || member.username || `Staff ${member.id}`;
  const code = member => member.employeeCode || member.staffCode || member.code || member.username || '';
  const roleLabel = member => (member.roles || []).map(role => String(typeof role==='string'?role:role.name || '').replace(/^ROLE_/, '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, letter=>letter.toUpperCase())).filter(Boolean).join(', ') || 'No role assigned';
  const results = loading || error ? [] : staff
    .filter(member => `${name(member)} ${member.username || ''} ${code(member)} ${member.phone || ''} ${roleLabel(member)}`.toLowerCase().includes((selected ? '' : query).trim().toLowerCase()))
    .map(member => ({ member, conflict: getConflict?.(member) }));
  if (getConflict) results.sort((a, b) => Number(Boolean(a.conflict)) - Number(Boolean(b.conflict)));
  const select = ({ member, conflict }) => {
    if (disabled || conflict) return;
    onChange(member.id);
    setQuery('');
    setOpen(false);
    setActive(0);
  };
  useLayoutEffect(()=>{
    if(!open || !portal)return;
    const reposition=()=>{
      const rect=root.current.getBoundingClientRect(),viewport=window.visualViewport;
      const bounds={width:viewport?.width || window.innerWidth,height:viewport?.height || window.innerHeight,left:viewport?.offsetLeft || 0,top:viewport?.offsetTop || 0};
      const next=dateRangePosition(rect,bounds,Math.min(300,Math.max(54,results.length*58)),Math.max(rect.width,320));
      setPosition({...next,maxHeight:Math.min(300,next.maxHeight)});
    };
    const outside=event=>{if(!root.current?.contains(event.target)&&!popup.current?.contains(event.target))setOpen(false);};
    reposition();document.addEventListener('pointerdown',outside);window.addEventListener('resize',reposition);window.addEventListener('scroll',reposition,true);
    window.visualViewport?.addEventListener('resize',reposition);
    return()=>{document.removeEventListener('pointerdown',outside);window.removeEventListener('resize',reposition);window.removeEventListener('scroll',reposition,true);window.visualViewport?.removeEventListener('resize',reposition);};
  },[open,portal,results.length]);
  const dropdown=(<div className={`purchase-product-results${getConflict ? ' staff-availability-results' : ''}`} role="listbox" id={resultsId} aria-label="Staff search results">
      {results.map((option,index)=>{
        const { member, conflict } = option;
        return (
          <button type="button" role="option" key={member.id} id={`${resultsId}-${index}`} aria-selected={index===active}
            disabled={Boolean(conflict)} onMouseDown={event=>event.preventDefault()} onMouseEnter={()=>setActive(index)} onClick={()=>select(option)}>
            <span className="purchase-result-product gtn-staff-result">
              <span className={`purchase-result-title${codePosition === 'left' ? '' : ` staff-result-code-${codePosition}`}`}>
                {codePosition==='left' && code(member) && <span className="purchase-result-code">{code(member)}</span>}
                <span className="purchase-result-name">{name(member)}</span>
                {codePosition!=='left' && code(member) && <span className="purchase-result-code">{code(member)}</span>}
              </span>
              {showDetails && member.phone && (
                <small><span><Phone size={12}/>{member.phone}</span></small>
              )}
            </span>
            {showRoles && (
              <span className="purchase-result-stock gtn-staff-role" style={{ color: '#64748b', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap', flexShrink: 0, marginLeft: 'auto' }}>
                <UserRound size={12} style={{ color: '#94a3b8' }}/>
                {roleLabel(member)}
              </span>
            )}
            {getConflict && (
              <span className="delivery-combobox-option-details">
                <span>
                  <StatusBadge status={conflict?.status || 'AVAILABLE'} label={conflict?.label || 'Available'} />
                  {conflict && <small title={conflict.descriptionTitle}>{conflict.description}</small>}
                </span>
              </span>
            )}
          </button>
        );
      })}
      {loading && <p role="status">Loading staff...</p>}
      {error && <p role="alert">{error}</p>}
      {error && onRetry && <button type="button" onMouseDown={event=>event.preventDefault()} onClick={onRetry}>Retry loading staff</button>}
      {!loading && !error && !results.length && <p>{query ? 'No matching staff found.' : 'No active, approved staff available.'}</p>}
    </div>);
  return <div ref={root} className="purchase-product-search gtn-staff-search" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget) && !popup.current?.contains(event.relatedTarget)) setOpen(false); }}>
    <label className="delivery-field-label-row">
      <span>{label}</span>
      {fieldError && <small className="delivery-field-inline-error" role="alert">{fieldError}</small>}
    </label>
    <div className="purchase-search-input delivery-combobox-input-wrap"><Search size={16} className="delivery-combobox-search-icon"/>
      <input className="erp-field delivery-combobox-input" aria-label={ariaLabel} role="combobox" aria-haspopup="listbox" aria-autocomplete="list" aria-expanded={open} aria-controls={resultsId}
        aria-activedescendant={open && results[active] ? `${resultsId}-${active}` : undefined}
        placeholder={placeholder ?? (showDetails ? 'Search staff by name, role, phone or code...' : showRoles ? 'Search staff by name, role or employee code...' : 'Search staff by name or employee code...')} disabled={disabled} value={selected ? name(selected) : query}
        data-has-clear={(value || query) ? 'true' : 'false'}
        style={selected && showRoles ? { paddingRight: (value || query) ? '140px' : '110px' } : undefined}
        onFocus={()=>{setOpen(true);setActive(0);}}
        onClick={()=>{setOpen(true);setActive(0);}}
        onChange={event=>{setQuery(event.target.value);onChange('');setOpen(true);setActive(0);}}
        onKeyDown={event=>{
          if(event.key==='Escape'){setOpen(false);return;}
          if(event.key==='ArrowDown'||event.key==='ArrowUp'){
            event.preventDefault();setOpen(true);setActive(index=>Math.max(0,Math.min(results.length-1,index+(event.key==='ArrowDown'?1:-1))));
          } else if(event.key==='Enter'&&open){event.preventDefault();if(results[active])select(results[active]);}
        }}/>
      {selected && showRoles && (
        <span
          className="staff-selected-role-badge"
          style={{
            position: 'absolute',
            right: (value || query) ? '56px' : '34px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            padding: '2px 8px',
            borderRadius: '9999px',
            fontSize: '11px',
            fontWeight: 500,
            background: '#f1f5f9',
            color: '#475569',
            border: '1px solid #e2e8f0',
            pointerEvents: 'none',
            whiteSpace: 'nowrap'
          }}
        >
          <UserRound size={11} style={{ color: '#94a3b8' }} />
          {roleLabel(selected)}
        </span>
      )}
      <div className="delivery-combobox-actions">
        {(value || query) && <button type="button" className="delivery-combobox-clear" aria-label="Clear staff search" tabIndex={-1} disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={()=>{onChange('');setQuery('');setOpen(true);}}><X size={14}/></button>}
        <button type="button" className={`delivery-combobox-chevron${open ? ' is-open' : ''}`} aria-label={`Toggle ${ariaLabel} dropdown`} tabIndex={-1} disabled={disabled} onMouseDown={e=>e.preventDefault()} onClick={()=>{if(disabled)return;setOpen(prev=>!prev);}}><ChevronDown size={15}/></button>
      </div>
    </div>
    {open && (portal ? createPortal(<div ref={popup} className="purchase-product-search staff-search-portal" style={position}>{dropdown}</div>,document.body) : dropdown)}
  </div>;
}
