import React, { useId, useState, useRef } from 'react';
import { Search, X, Phone, UserRound } from 'lucide-react';
import './PurchaseProductSearch.css';
import './FilterSelect.css';

export default function CustomerSearch({
  id,
  customers = [],
  value,
  onChange,
  onSelectCustomer,
  disabled = false,
  label = 'Customer *',
  ariaLabel = 'Customer',
  placeholder = 'Search customer by name, phone...',
  className = '',
  required = false,
  showAddress = false,
  showContactDetails = true,
  inlineAddress = false,
  addressPosition = 'bottom',
  codeAppearance = 'accent',
  customerName = '',
  allowCustom = false,
  onTextChange,
  compactResults = false,
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(allowCustom ? -1 : 0);
  const inputRef = useRef(null);
  const resultsId = useId();

  const selected = customers.find((c) => String(c.id) === String(value));
  const results = customers.filter((c) => {
    const searchStr = `${c.name || ''} ${c.code || c.customerCode || c.id || ''} ${c.phone || ''} ${c.email || ''} ${showAddress ? c.address || '' : ''}`.toLowerCase();
    const q = (selected && !query ? '' : query).trim().toLowerCase();
    return !q || searchStr.includes(q);
  });

  const select = (customer) => {
    onChange(customer.id);
    if (onSelectCustomer) onSelectCustomer(customer);
    if (allowCustom && onTextChange) onTextChange(customer.name);
    setQuery('');
    setOpen(false);
    setActive(allowCustom ? -1 : 0);
  };

  const selectCustom = (name) => {
    const trimmed = (name || '').trim();
    onChange('');
    if (onSelectCustomer) onSelectCustomer(null);
    if (onTextChange) onTextChange(trimmed);
    setQuery(trimmed);
    setOpen(false);
    setActive(allowCustom ? -1 : 0);
  };

  const handleClear = () => {
    onChange('');
    if (onSelectCustomer) onSelectCustomer(null);
    if (allowCustom && onTextChange) onTextChange('');
    setQuery('');
    setOpen(true);
    setActive(allowCustom ? -1 : 0);
    inputRef.current?.focus();
  };

  const displayValue = query !== ''
    ? query
    : selected
    ? [selected.name, inlineAddress ? selected.address : null].filter(Boolean).join(' · ')
    : (allowCustom && customerName ? customerName : '');

  const hasValue = Boolean(value || query || (allowCustom && customerName));
  const trimmedQuery = query.trim();
  const showCustomOption = allowCustom && trimmedQuery && (!selected || selected.name !== trimmedQuery);

  return (
    <div
      className={`purchase-product-search supplier-search-container ${className}`.trim()}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
          if (allowCustom && query.trim() && !value) {
            selectCustom(query.trim());
          }
        }
      }}
    >
      {label && <label>{label}</label>}
      <div className="purchase-search-input">
        <Search size={16} />
        <input
          ref={inputRef}
          id={id}
          className="erp-field"
          aria-label={ariaLabel}
          role="searchbox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={resultsId}
          aria-activedescendant={open && results[active] ? `${resultsId}-${active}` : undefined}
          placeholder={placeholder}
          disabled={disabled}
          value={displayValue}
          onFocus={(e) => {
            setOpen(true);
            setActive(allowCustom ? -1 : 0);
            e.target.select();
          }}
          onClick={(e) => {
            setOpen(true);
            setActive(allowCustom ? -1 : 0);
            e.target.select();
          }}
          onChange={(event) => {
            const nextVal = event.target.value;
            setQuery(nextVal);
            if (value) {
              onChange('');
              if (onSelectCustomer) onSelectCustomer(null);
            }
            if (allowCustom && onTextChange) {
              onTextChange(nextVal);
            }
            setOpen(true);
            setActive(allowCustom ? -1 : 0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setOpen(false);
              return;
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setOpen(true);
              setActive((index) => {
                if (event.key === 'ArrowDown') {
                  if (index === -1) return results.length > 0 ? 0 : -1;
                  return Math.min(results.length - 1, index + 1);
                } else {
                  if (index <= 0) return allowCustom ? -1 : 0;
                  return index - 1;
                }
              });
            } else if (event.key === 'Enter') {
              if (open) {
                event.preventDefault();
                if (results.length > 0 && active >= 0 && results[active]) {
                  select(results[active]);
                } else if (allowCustom && (query.trim() || customerName.trim())) {
                  selectCustom(query.trim() || customerName.trim());
                }
              }
            }
          }}
        />
        {hasValue && !disabled && (
          <button
            type="button"
            className="customer-search-clear"
            aria-label="Clear customer search"
            onClick={handleClear}
          >
            <X size={15} />
          </button>
        )}
      </div>
      <button
        type="button"
        className="modern-filter-trigger"
        aria-hidden="true"
        tabIndex={-1}
        style={{ display: 'none' }}
        onClick={() => {
          setOpen(true);
          setActive(allowCustom ? -1 : 0);
        }}
      />
      <select
        className="modern-select-native erp-field"
        aria-hidden="true"
        tabIndex={-1}
        value={value || ''}
        onChange={(event) => {
          const cust = customers.find((c) => String(c.id) === String(event.target.value));
          onChange(event.target.value);
          if (onSelectCustomer) onSelectCustomer(cust || null);
          if (allowCustom && onTextChange) onTextChange(cust ? cust.name : '');
        }}
        required={required}
        disabled={disabled}
      >
        <option value="">Select customer</option>
        {customers.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      {open && (
        <div className="purchase-product-results" role="listbox" id={resultsId} aria-label="Customer search results">
          {showCustomOption && (
            <button
              type="button"
              role="option"
              aria-selected={active === -1}
              className="purchase-result-custom-customer"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 12px',
                background: active === -1 ? '#f0fdf4' : '#fafafa',
                border: 'none',
                borderBottom: '1px solid #e2e8f0',
                width: '100%',
                textAlign: 'left',
                cursor: 'pointer',
                color: '#15803d',
                fontWeight: 600,
                fontSize: 'var(--erp-text-caption)',
              }}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => allowCustom && setActive(-1)}
              onClick={() => selectCustom(trimmedQuery)}
            >
              <UserRound size={15} style={{ color: '#16a34a', flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                Use <strong>"{trimmedQuery}"</strong> as Walk-in Customer
              </span>
            </button>
          )}
          {results.slice(0, 30).map((customer, index) => {
            const customerCode = customer.code || customer.customerCode || customer.id;
            return (
            <button
              type="button"
              role="option"
              key={customer.id}
              id={`${resultsId}-${index}`}
              data-value={customer.id}
              aria-selected={index === active}
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => select(customer)}
            >
              {compactResults ? <span className="purchase-result-product customer-search-compact-result">
                <span className="customer-search-compact-title">
                  <span className="purchase-result-name">{customer.name}</span>
                  {customerCode && <span className="customer-search-compact-code">{customerCode}</span>}
                </span>
                {showAddress && customer.address && <small className="purchase-result-details customer-search-compact-address" title={customer.address}>{customer.address}</small>}
              </span> : <>
              <span className="purchase-result-product">
                <span className="purchase-result-name" style={{ fontWeight: 600 }}>{customer.name}{inlineAddress && showAddress && customer.address && <span className="customer-search-inline-address"> · {customer.address}</span>}</span>
                {!inlineAddress && showAddress && addressPosition !== 'right' && customer.address && <small className="purchase-result-details">{customer.address}</small>}
                {showContactDetails && (customer.phone || customer.email) && (
                  <small style={{ display: 'flex', gap: '8px', color: '#64748b', fontSize: 'var(--erp-text-caption)' }}>
                    {customer.phone && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        <Phone size={11} /> {customer.phone}
                      </span>
                    )}
                    {customer.email && <span>{customer.email}</span>}
                  </small>
                )}
              </span>
              {!inlineAddress && showAddress && addressPosition === 'right' && customer.address && (
                <span className="purchase-result-address" title={customer.address}>
                  {customer.address}
                </span>
              )}
              {(customer.code || customer.customerCode || customer.id) && (
                <span className={codeAppearance === 'secondary' ? 'purchase-result-address' : 'purchase-result-stock'} style={codeAppearance === 'secondary' ? undefined : { color: 'var(--erp-accent)', fontWeight: 600 }}>
                  {customer.code || customer.customerCode || customer.id}
                </span>
              )}
              </>}
            </button>
          );})}
          {!results.length && !showCustomOption && (
            <p style={{ padding: '8px 12px', margin: 0, color: '#64748b' }}>No matching customers found.</p>
          )}
        </div>
      )}
    </div>
  );
}
