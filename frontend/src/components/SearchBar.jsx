import React from 'react';
import { Search, X } from 'lucide-react';

/**
 * Global standardized search bar component matching GRN & Supplier themes.
 * Blue focus border, fixed height (38px), search icon, and clear action.
 */
export default function SearchBar({
  value = '',
  onChange,
  onClear,
  placeholder = 'Search...',
  ariaLabel,
  className = '',
  style = {},
  inputStyle = {},
  disabled = false,
  autoFocus = false,
  inputRef,
  onKeyDown,
  onFocus,
  onClick,
}) {
  return (
    <div
      className={`erp-search-group ${className}`}
      style={{
        position: 'relative',
        flex: 1,
        minWidth: '200px',
        ...style,
      }}
    >
      <Search
        size={16}
        style={{
          position: 'absolute',
          left: '12px',
          top: 'calc(50% - 8px)',
          color: '#64748b',
          pointerEvents: 'none',
        }}
      />
      <input
        ref={inputRef}
        autoFocus={autoFocus}
        onKeyDown={onKeyDown}
        type="text"
        className="erp-field erp-search-input"
        aria-label={ariaLabel || placeholder}
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        onClick={onClick}
        onChange={onChange}
        style={{
          width: '100%',
          height: 'var(--erp-control-height, 38px)',
          padding: '0 34px 0 36px',
          border: '1px solid #cbd5e1',
          borderRadius: '6px',
          outline: 'none',
          backgroundColor: '#ffffff',
          color: '#0f172a',
          fontSize: 'var(--erp-text-field, 0.85rem)',
          boxSizing: 'border-box',
          boxShadow: 'none',
          transition: 'border-color 0.15s ease, background-color 0.15s ease',
          ...inputStyle,
        }}
        onFocus={(e) => {
          e.currentTarget.style.borderColor = '#0284c7';
          e.currentTarget.style.backgroundColor = '#f8fbff';
          e.currentTarget.style.boxShadow = 'none';
          onFocus?.(e);
        }}
        onBlur={(e) => {
          e.currentTarget.style.borderColor = '#cbd5e1';
          e.currentTarget.style.backgroundColor = '#ffffff';
          e.currentTarget.style.boxShadow = 'none';
        }}
      />
      {value && onClear && (
        <button
          type="button"
          onClick={onClear}
          disabled={disabled}
          style={{
            position: 'absolute',
            right: '8px',
            top: 'calc(50% - 11px)',
            width: '22px',
            height: '22px',
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            color: '#64748b',
            padding: '0',
            borderRadius: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          title="Clear search text"
          aria-label="Clear search text"
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
}
