import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { dateRangePosition } from './DateRangePicker';
import StatusBadge from './StatusBadge';
import './PurchaseProductSearch.css';

let closeActiveSearchableSelect = null;

/**
 * Searchable combobox field providing both an inline search bar and a portal dropdown
 * so users can either type to filter or click the dropdown chevron to browse options.
 */
export default function SearchableSelect({
  options = [],
  value = '',
  onChange,
  disabled = false,
  required = false,
  label,
  ariaLabel,
  placeholder = 'Search or select...',
  emptyMessage = 'No matching options found.',
  title,
  id: fieldId,
  fieldError = '',
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState({});
  const root = useRef(null);
  const inputRef = useRef(null);
  const popup = useRef(null);
  const list = useRef(null);
  const listId = useId();

  const selected = options.find(opt => String(opt.value) === String(value));
  const filterText = (selected && query === '' ? '' : query).trim().toLowerCase();
  const matches = options.filter(opt => {
    if (!filterText) return true;
    const details = opt.details?.map(({ status, label, description, descriptionTitle }) => [label || status?.replaceAll('_', ' '), description, descriptionTitle].join(' ')).join(' ');
    const hay = `${opt.label || ''} ${opt.subLabel || ''} ${opt.searchText || ''} ${details || ''}`.toLowerCase();
    return hay.includes(filterText);
  });

  const choose = opt => {
    if (!opt || opt.disabled || disabled) return;
    onChange?.(opt.value);
    setQuery('');
    setOpen(false);
    setActive(0);
  };

  const clearSelection = e => {
    e.stopPropagation();
    if (disabled) return;
    onChange?.('');
    setQuery('');
    setActive(0);
    setOpen(true);
    inputRef.current?.focus();
  };

  useLayoutEffect(() => {
    if (!open) return;
    const selfClose = () => setOpen(false);
    if (closeActiveSearchableSelect && closeActiveSearchableSelect !== selfClose) {
      closeActiveSearchableSelect();
    }
    closeActiveSearchableSelect = selfClose;
    const reposition = () => {
      if (!root.current) return;
      const rect = root.current.getBoundingClientRect();
      const viewport = window.visualViewport;
      const bounds = {
        width: viewport?.width || window.innerWidth,
        height: viewport?.height || window.innerHeight,
        left: viewport?.offsetLeft || 0,
        top: viewport?.offsetTop || 0,
      };
      const estimatedHeight = Math.min(300, Math.max(52, list.current?.scrollHeight || matches.length * 38));
      const next = dateRangePosition(rect, bounds, estimatedHeight, Math.max(rect.width, 240));
      setPosition({ ...next, maxHeight: Math.min(300, next.maxHeight) });
    };
    const outside = event => {
      if (!root.current?.contains(event.target) && !popup.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    reposition();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(reposition);
    if (popup.current) observer?.observe(popup.current);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    window.visualViewport?.addEventListener('resize', reposition);
    return () => {
      if (closeActiveSearchableSelect === selfClose) closeActiveSearchableSelect = null;
      observer?.disconnect();
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
      window.visualViewport?.removeEventListener('resize', reposition);
    };
  }, [open, matches.length]);

  useLayoutEffect(() => {
    if (open) {
      list.current?.querySelector('[data-active="true"]')?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [active, open]);

  const showClear = !disabled && Boolean((value !== '' && value != null) || query);
  const displayValue = query !== '' ? query : (selected ? selected.label : '');

  return (
    <div
      ref={root}
      className="purchase-product-search delivery-searchable-select"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget) && !popup.current?.contains(event.relatedTarget)) {
          setOpen(false);
          setQuery('');
        }
      }}
    >
      {label && (
        <label htmlFor={fieldId} className="delivery-field-label-row">
          <span>{label}</span>
          {fieldError && <small className="delivery-field-inline-error" role="alert">{fieldError}</small>}
        </label>
      )}
      <div className="purchase-search-input delivery-combobox-input-wrap">
        <Search size={15} className="delivery-combobox-search-icon" />
        <input
          ref={inputRef}
          id={fieldId}
          type="text"
          className="erp-field delivery-combobox-input"
          aria-label={ariaLabel || label}
          title={title || ariaLabel}
          role="combobox"
          aria-haspopup="listbox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-required={required || undefined}
          aria-controls={listId}
          aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
          placeholder={placeholder}
          disabled={disabled}
          value={displayValue}
          data-has-clear={showClear ? 'true' : 'false'}
          onFocus={e => {
            if (disabled) return;
            setOpen(true);
            setActive(Math.max(0, matches.findIndex(o => String(o.value) === String(value))));
            e.target.select();
          }}
          onClick={e => {
            if (disabled) return;
            setOpen(true);
            e.target.select();
          }}
          onChange={e => {
            if (disabled) return;
            setQuery(e.target.value);
            if (value !== '' && value != null) onChange?.('');
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={e => {
            if (disabled) return;
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              setQuery('');
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setOpen(true);
              setActive(idx => Math.max(0, Math.min(matches.length - 1, idx + (e.key === 'ArrowDown' ? 1 : -1))));
            } else if (e.key === 'Enter' && open) {
              e.preventDefault();
              choose(matches[active]);
            } else if (e.key === 'Tab') {
              setOpen(false);
            }
          }}
        />
        <div className="delivery-combobox-actions">
          {showClear && (
            <button
              type="button"
              className="delivery-combobox-clear"
              aria-label={`Clear ${ariaLabel || 'selection'}`}
              tabIndex={-1}
              disabled={disabled}
              onMouseDown={e => e.preventDefault()}
              onClick={clearSelection}
            >
              <X size={14} />
            </button>
          )}
          <button
            type="button"
            className={`delivery-combobox-chevron${open ? ' is-open' : ''}`}
            aria-label={`Toggle ${ariaLabel || 'options'} dropdown`}
            tabIndex={-1}
            disabled={disabled}
            onMouseDown={e => e.preventDefault()}
            onClick={() => {
              if (disabled) return;
              if (open) {
                setOpen(false);
              } else {
                setActive(Math.max(0, matches.findIndex(o => String(o.value) === String(value))));
                setOpen(true);
                inputRef.current?.focus();
              }
            }}
          >
            <ChevronDown size={15} />
          </button>
        </div>
      </div>

      {open && !disabled && createPortal(
        <div ref={popup} className="purchase-product-search delivery-combobox-portal" style={position}>
          <div ref={list} id={listId} className="purchase-product-results" role="listbox" aria-label={`${ariaLabel || 'Select'} options`}>
            {matches.map((opt, index) => {
              const isSelected = String(opt.value) === String(value);
              const hasDetails = Boolean(opt.details?.length);
              return (
                <button
                  key={opt.value}
                  id={`${listId}-${index}`}
                  type="button"
                  role="option"
                  disabled={opt.disabled}
                  aria-selected={isSelected}
                  data-active={index === active}
                  onMouseDown={e => e.preventDefault()}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(opt)}
                >
                  <span className="purchase-result-product">
                    <span className="purchase-result-title">
                      {opt.code && <span className="purchase-result-code">{opt.code}</span>}
                      <span className="purchase-result-name">{opt.label}</span>
                      {isSelected && hasDetails && <Check size={14} className="delivery-combobox-check" />}
                    </span>
                    {opt.subLabel && <small className="delivery-combobox-sublabel">{opt.subLabel}</small>}
                  </span>
                  {hasDetails && (
                    <span className="delivery-combobox-option-details">
                      {opt.details.map(({ status, label, description, descriptionTitle }) => (
                        <span key={status}>
                          <StatusBadge status={status} label={label} />
                          {description && <small title={descriptionTitle}>{description}</small>}
                        </span>
                      ))}
                    </span>
                  )}
                  {isSelected && !hasDetails && <Check size={14} className="delivery-combobox-check" />}
                </button>
              );
            })}
            {matches.length === 0 && <p>{emptyMessage}</p>}
          </div>
        </div>,
        root.current?.closest('dialog') || document.body
      )}
    </div>
  );
}
