import React, { useId, useState } from 'react';
import { Search, X, Phone } from 'lucide-react';
import './PurchaseProductSearch.css';
import './FilterSelect.css';

export default function SupplierSearch({
  suppliers = [],
  value,
  onChange,
  disabled = false,
  label = 'Supplier *',
  ariaLabel = 'Supplier',
  placeholder = 'Search supplier...',
  className = '',
  required = false,
  entityLabel = 'Supplier',
  showAddress = false,
  showContact = true,
  addressPosition = 'below',
  codeAppearance = 'code',
  selectOnFocus = false,
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const resultsId = useId();

  const selected = suppliers.find(s => String(s.id) === String(value));
  const results = suppliers.filter(s => {
    const searchStr = `${s.name || ''} ${s.code || s.supplierCode || ''} ${s.contactPerson || ''} ${s.phone || ''} ${s.email || ''} ${showAddress?s.address || '':''}`.toLowerCase();
    const q = (selected && !query ? '' : query).trim().toLowerCase();
    return !q || searchStr.includes(q);
  });

  const select = supplier => {
    onChange(supplier.id);
    setQuery('');
    setOpen(false);
    setActive(0);
  };

  const handleClear = () => {
    onChange('');
    setQuery('');
    setOpen(false);
    setActive(0);
  };

  const selectedLabel = selected && showAddress && addressPosition === 'right'
    ? [selected.name, selected.address].filter(Boolean).join(' - ') : selected?.name;
  const displayValue = selected ? (query ? query : selectedLabel) : query;

  return (
    <div
      className={`purchase-product-search supplier-search-container ${className}`.trim()}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
        }
      }}
    >
      {label && <label>{label}</label>}
      <div className="purchase-search-input">
        <Search size={16} />
        <input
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
          onFocus={event => {
            if(selectOnFocus) event.target.select();
            setOpen(true);
            setActive(0);
          }}
          onClick={event=>{if(selectOnFocus && selected)event.currentTarget.select();}}
          onChange={event => {
            setQuery(event.target.value);
            if (value) onChange('');
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              setOpen(false);
              return;
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setOpen(true);
              setActive(index =>
                Math.max(0, Math.min(results.length - 1, index + (event.key === 'ArrowDown' ? 1 : -1)))
              );
            } else if (event.key === 'Enter' && open) {
              event.preventDefault();
              if (results[active]) select(results[active]);
            }
          }}
        />
        {(value || query) && !disabled && (
          <button
            type="button"
            aria-label={`Clear ${entityLabel.toLowerCase()} search`}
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
          setActive(0);
        }}
      />
      <select
        className="modern-select-native erp-field"
        aria-hidden="true"
        tabIndex={-1}
        value={value || ''}
        onChange={event => onChange(event.target.value)}
        required={required}
        disabled={disabled}
      >
        <option value="">Select {entityLabel.toLowerCase()}</option>
        {suppliers.map(s => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      {open && (
        <div className="purchase-product-results" role="listbox" id={resultsId} aria-label={`${entityLabel} search results`}>
          {results.map((supplier, index) => (
            <button
              type="button"
              role="option"
              key={supplier.id}
              id={`${resultsId}-${index}`}
              data-value={supplier.id}
              aria-selected={index === active}
              onMouseDown={event => event.preventDefault()}
              onMouseEnter={() => setActive(index)}
              onClick={() => select(supplier)}
            >
              <span className="purchase-result-product">
                <span className="purchase-result-name" style={{ fontWeight: 600 }}>{supplier.name}</span>
                {showAddress && addressPosition !== 'right' && supplier.address && <small className="purchase-result-details">{supplier.address}</small>}
                {showContact && (supplier.contactPerson || supplier.phone) && (
                  <small style={{ display: 'flex', gap: '8px', color: '#64748b', fontSize: 'var(--erp-text-caption)' }}>
                    {supplier.contactPerson && <span>{supplier.contactPerson}</span>}
                    {supplier.phone && (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        <Phone size={11} /> {supplier.phone}
                      </span>
                    )}
                  </small>
                )}
              </span>
              {showAddress && addressPosition === 'right' && supplier.address && (
                <span className="purchase-result-address" title={supplier.address}>{supplier.address}</span>
              )}
              {(supplier.code || supplier.supplierCode) && (
                <span className={codeAppearance === 'secondary' ? 'purchase-result-address' : 'purchase-result-stock'} style={codeAppearance === 'secondary' ? undefined : { color: 'var(--erp-accent)', fontWeight: 600 }}>
                  {supplier.code || supplier.supplierCode}
                </span>
              )}
            </button>
          ))}
          {!results.length && <p>No matching {entityLabel==='Staff'?'staff':`${entityLabel.toLowerCase()}s`} found.</p>}
        </div>
      )}
    </div>
  );
}
