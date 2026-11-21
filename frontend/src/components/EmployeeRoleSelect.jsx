import React, {useId, useLayoutEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Check, Search, X} from 'lucide-react';
import {dateRangePosition} from './DateRangePicker';
import './PurchaseProductSearch.css';
import './EmployeeRoleSelect.css';

export const roleCode = role => {
  if (!role || typeof role === 'string') return '';
  if (role.roleCode && String(role.roleCode).trim()) return String(role.roleCode).trim();
  if (role.id != null) return 'ROL-' + String(role.id).padStart(3, '0');
  return '';
};

export default function EmployeeRoleSelect({roles, value, formatRoleName, onToggle, onClear, isSuperAdmin, invalid}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState({});
  const root = useRef(null), input = useRef(null), popup = useRef(null);
  const id = useId();
  const nameOf = role => typeof role === 'string' ? role : role.name;
  const matches = roles.filter(role => [nameOf(role), formatRoleName(nameOf(role)), roleCode(role), role.description || ''].some(text => text.toLowerCase().includes(query.trim().toLowerCase())));
  const locked = name => isSuperAdmin && ['ROLE_SUPER_ADMIN', 'SUPER_ADMIN'].includes(name);
  const close = () => {setOpen(false); setQuery('');};
  const toggle = name => {if (!locked(name)) {onToggle(name); input.current?.focus();}};

  useLayoutEffect(() => {
    if (!open) return;
    const reposition = () => {
      const rect = root.current.getBoundingClientRect(), viewport = window.visualViewport;
      const next = dateRangePosition(rect, {width:viewport?.width || window.innerWidth, height:viewport?.height || window.innerHeight, left:viewport?.offsetLeft || 0, top:viewport?.offsetTop || 0}, popup.current?.getBoundingClientRect().height, Math.max(220, rect.width));
      setPosition(previous => Object.keys(next).every(key => previous[key] === next[key]) ? previous : next);
    };
    const outside = event => {if (!root.current?.contains(event.target) && !popup.current?.contains(event.target)) close();};
    reposition();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reposition);
    if (popup.current) observer?.observe(popup.current);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {observer?.disconnect(); document.removeEventListener('pointerdown', outside); window.removeEventListener('resize', reposition); window.removeEventListener('scroll', reposition, true);};
  }, [open]);

  const keydown = event => {
    if (event.key === 'Escape' && open) {event.preventDefault(); event.stopPropagation(); close(); input.current?.focus();}
    else if (event.key === 'Tab') close();
    else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      if (!open) {setOpen(true); setActive(0);}
      else setActive(index => Math.max(0, Math.min(matches.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1))));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (!open) setOpen(true);
      else if (matches[active]) toggle(nameOf(matches[active]));
    }
  };
  useLayoutEffect(() => {
    if (!open) return;
    const list = popup.current?.querySelector('[role="listbox"]');
    const option = list?.querySelector('[data-active="true"]');
    if (!list || !option) return;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
  }, [active, open]);

  return <>
    <div ref={root} className="purchase-product-search employee-role-search">
      <div className="purchase-search-input">
        <Search size={16} />
        <input ref={input} id="employee-roles" name="roles" className="erp-field" role="combobox" aria-label="Assign Role" aria-expanded={open} aria-haspopup="listbox" aria-controls={id} aria-autocomplete="list" aria-activedescendant={open && matches[active] ? `${id}-${active}` : undefined} aria-invalid={invalid || undefined}
          autoComplete="off" placeholder="Search roles..." value={open ? query : value.map(formatRoleName).join(', ')}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={event => {setQuery(event.target.value); setActive(0); setOpen(true);}} onKeyDown={keydown} />
        {(query || value.length > 0) && !isSuperAdmin && <button type="button" aria-label="Clear assigned roles" onMouseDown={event => event.preventDefault()} onClick={() => {onClear(); close();}}><X size={15} /></button>}
      </div>
    </div>
    {open && createPortal(<div ref={popup} className="purchase-product-search employee-role-popup purchasing-no-shadows" style={position}>
      <div id={id} role="listbox" aria-label="Available roles" aria-multiselectable="true" className="purchase-product-results">
        {matches.map((role, index) => {
          const name = nameOf(role), selected = value.includes(name);
          const rCode = roleCode(role);
          return <button key={name} id={`${id}-${index}`} type="button" role="option" tabIndex={-1} data-role={name} aria-selected={selected} data-active={index === active} disabled={locked(name)} onMouseEnter={() => setActive(index)} onMouseDown={event => event.preventDefault()} onClick={() => toggle(name)}>
            <span className="purchase-result-product employee-role-result-row">
              <span className="purchase-result-name">{formatRoleName(name)}</span>
              <span className="employee-role-meta">
                {rCode && <span className="purchase-result-code employee-role-code">{rCode}</span>}
                {selected && <Check size={14} />}
              </span>
            </span>
          </button>;
        })}
        {!matches.length && <p>{query ? 'No matching roles' : 'No active roles available'}</p>}
      </div>
    </div>, document.body)}
  </>;
}
