import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Search, UserRound, X } from 'lucide-react';
import { dateRangePosition } from './DateRangePicker';
import './PurchaseProductSearch.css';
import './EmployeeRoleSelect.css';

const nameOf = (group) => group?.groupName || group?.name || group?.routeName || `Group ${group?.id ?? ''}`;
const codeOf = (group) => group?.groupCode || group?.routeCode || '';
const staffIdOf = (group) => group?.assignedStaffId || group?.salesmanId || group?.salesRepId || '';
const staffNameOf = (group) => group?.assignedStaffName || group?.salesmanName || group?.salesRepName || '';

export function CustomerGroupChips({ groups = [], disabled = false, onRemove, className = '' }) {
  if (!groups.length) return null;
  return (
    <div className={`customer-group-chips ${className}`.trim()} aria-label="Assigned customer groups">
      {groups.map((group) => {
        const gCode = codeOf(group);
        const gName = nameOf(group);
        return (
          <span key={group.id} className="customer-group-chip">
            {gCode && <span className="customer-group-chip-code">{gCode}</span>}
            <span>{gName}</span>
            {!disabled && onRemove && (
              <button
                type="button"
                aria-label={`Remove ${gName}`}
                onClick={() => onRemove(String(group.id))}
              >
                <X size={12} />
              </button>
            )}
          </span>
        );
      })}
    </div>
  );
}

/** Searchable multi-select dropdown for assigning active customer groups to a customer. */
export default function CustomerGroupSelect({
  groups = [],
  value = [],
  onToggle,
  onClear,
  disabled = false,
  invalid = false,
  showSelectedChips = true,
  placeholder = 'Search active customer groups by name, code, or staff...',
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState({});
  const root = useRef(null);
  const input = useRef(null);
  const popup = useRef(null);
  const id = useId();

  const activeGroups = (groups || []).filter(
    (group) =>
      group &&
      !group.deleted &&
      !group.isDeleted &&
      !group.isDraft &&
      group.status !== 'DRAFT' &&
      group.status !== 'INACTIVE' &&
      group.isActive !== false
  );

  const selectedIds = (value || []).map(String);
  const selectedGroups = activeGroups.filter((group) => selectedIds.includes(String(group.id)));
  const selectedStaffIds = new Set(
    selectedGroups.map(staffIdOf).filter(Boolean).map(String)
  );

  const staffConflictFor = (group) => {
    const staffId = staffIdOf(group);
    if (!staffId || selectedIds.includes(String(group.id)) || selectedStaffIds.size === 0) return '';
    if (selectedStaffIds.has(String(staffId))) return '';
    const existing = selectedGroups.find((item) => {
      const existingStaffId = staffIdOf(item);
      return existingStaffId && String(existingStaffId) !== String(staffId);
    });
    return staffNameOf(existing) || 'another staff member';
  };

  const trimmed = query.trim().toLowerCase();
  const matches = activeGroups.filter((group) => {
    if (!trimmed) return true;
    return [nameOf(group), codeOf(group), staffNameOf(group), group.description || '']
      .some((text) => String(text).toLowerCase().includes(trimmed));
  });

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  const toggle = (group) => {
    if (disabled || !group || staffConflictFor(group)) return;
    onToggle?.(String(group.id));
    input.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open) return;
    const reposition = () => {
      if (!root.current) return;
      const rect = root.current.getBoundingClientRect();
      const viewport = window.visualViewport;
      const next = dateRangePosition(
        rect,
        {
          width: viewport?.width || window.innerWidth,
          height: viewport?.height || window.innerHeight,
          left: viewport?.offsetLeft || 0,
          top: viewport?.offsetTop || 0,
        },
        popup.current?.getBoundingClientRect().height,
        Math.max(240, rect.width)
      );
      setPosition((previous) =>
        Object.keys(next).every((key) => previous[key] === next[key]) ? previous : next
      );
    };
    const outside = (event) => {
      if (!root.current?.contains(event.target) && !popup.current?.contains(event.target)) {
        close();
      }
    };
    reposition();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reposition);
    if (popup.current) observer?.observe(popup.current);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      observer?.disconnect();
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open) return;
    const list = popup.current?.querySelector('[role="listbox"]');
    const option = list?.querySelector('[data-active="true"]');
    if (!list || !option) return;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
    }
  }, [active, open]);

  const keydown = (event) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      close();
      input.current?.focus();
    } else if (event.key === 'Tab') {
      close();
    } else if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setActive(0);
      } else {
        setActive((index) =>
          Math.max(0, Math.min(matches.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))
        );
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (!open) setOpen(true);
      else if (matches[active]) toggle(matches[active]);
    }
  };

  return (
    <>
      <div ref={root} className="purchase-product-search employee-role-search customer-group-select">
        <div className="purchase-search-input">
          <Search size={16} />
          <input
            ref={input}
            id="customer-groups"
            name="customerGroupIds"
            className="erp-field"
            role="combobox"
            aria-label="Assign Customer Group"
            aria-expanded={open}
            aria-haspopup="listbox"
            aria-controls={id}
            aria-autocomplete="list"
            aria-activedescendant={open && matches[active] ? `${id}-${active}` : undefined}
            aria-invalid={invalid || undefined}
            autoComplete="off"
            disabled={disabled}
            placeholder={placeholder}
            value={open ? query : selectedGroups.map(nameOf).join(', ')}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
              setOpen(true);
            }}
            onKeyDown={keydown}
          />
          {(query || selectedGroups.length > 0) && !disabled && (
            <button
              type="button"
              aria-label="Clear assigned customer groups"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onClear?.();
                close();
              }}
            >
              <X size={15} />
            </button>
          )}
        </div>
        {showSelectedChips && (
          <CustomerGroupChips groups={selectedGroups} disabled={disabled} onRemove={onToggle} />
        )}
      </div>
      {open &&
        createPortal(
          <div
            ref={popup}
            className="purchase-product-search employee-role-popup customer-group-select-popup purchasing-no-shadows"
            style={position}
          >
            <div
              id={id}
              role="listbox"
              aria-label="Available active customer groups"
              aria-multiselectable="true"
              className="purchase-product-results"
            >
              {matches.map((group, index) => {
                const selected = selectedIds.includes(String(group.id));
                const gCode = codeOf(group);
                const sName = staffNameOf(group);
                const conflict = staffConflictFor(group);
                return (
                  <button
                    key={group.id}
                    id={`${id}-${index}`}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    data-group-id={group.id}
                    aria-selected={selected}
                    data-active={index === active}
                    disabled={Boolean(conflict)}
                    title={conflict ? `Assigned to ${sName || 'different staff'} (conflicts with ${conflict})` : undefined}
                    onMouseEnter={() => setActive(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => toggle(group)}
                  >
                    <span className="purchase-result-product employee-role-result-row">
                      <span className="customer-group-option-text">
                        <span className="purchase-result-name">{nameOf(group)}</span>
                        {(sName || conflict) && (
                          <small className="customer-group-staff-meta">
                            <UserRound size={11} />
                            {conflict ? `Staff conflict (${sName || 'other'})` : sName}
                          </small>
                        )}
                      </span>
                      <span className="employee-role-meta">
                        {gCode && <span className="purchase-result-code employee-role-code">{gCode}</span>}
                        {selected && <Check size={14} />}
                      </span>
                    </span>
                  </button>
                );
              })}
              {!matches.length && (
                <p>{query ? 'No matching active customer groups' : 'No active customer groups available'}</p>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
