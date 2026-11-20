import React, { useMemo } from 'react';
import { getCountries, getCountryCallingCode, getExampleNumber, parsePhoneNumberFromString } from 'libphonenumber-js/max';
import examples from 'libphonenumber-js/mobile/examples';
import { Phone } from 'lucide-react';
import FilterSelect from './FilterSelect';

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const countries = getCountries().sort((a, b) => regionNames.of(a).localeCompare(regionNames.of(b)));

export default function InternationalPhoneInput({
  value,
  country = 'LK',
  onChange,
  onCountryChange,
  error,
  onBlur,
  name = 'phone',
  id = 'employee-phone',
  disabled = false,
}) {
  const callingCode = useMemo(() => {
    try {
      return getCountryCallingCode(country);
    } catch {
      return '94';
    }
  }, [country]);

  const example = useMemo(() => {
    try {
      return getExampleNumber(country, examples)?.formatNational();
    } catch {
      return '';
    }
  }, [country]);

  // Strip country calling code prefix for display so the code is not shown twice
  const displayValue = useMemo(() => {
    if (!value) return '';
    const str = String(value).trim();
    if (country === 'LK') {
      if (str.startsWith('+94')) {
        return str.replace(/^\+94\s*/, '').replace(/\D/g, '').slice(0, 10);
      }
      if (str.startsWith('0094')) {
        return str.replace(/^0094\s*/, '').replace(/\D/g, '').slice(0, 10);
      }
      return str.replace(/\D/g, '').slice(0, 10);
    } else if (callingCode) {
      if (str.startsWith(`+${callingCode}`)) {
        return str.replace(new RegExp(`^\\+${callingCode}\\s*`), '');
      }
      if (str.startsWith(`00${callingCode}`)) {
        return str.replace(new RegExp(`^00${callingCode}\\s*`), '');
      }
    }
    return str;
  }, [value, country, callingCode]);

  const handleInputChange = (event) => {
    const raw = event.target.value;
    if (country === 'LK') {
      // Sri Lankan selected: only numeric digits, max 10 digits (e.g. 0771234567 or 771234567)
      let digits = raw.replace(/\D/g, '');
      if (digits.length > 10) {
        digits = digits.slice(0, 10);
      }
      onChange(digits);
    } else {
      let clean = raw.replace(/[^\d\s()-]/g, '');
      if (clean.length > 15) {
        clean = clean.slice(0, 15);
      }
      onChange(clean);
    }
  };

  const handlePaste = (event) => {
    event.preventDefault();
    const pasted = event.clipboardData.getData('text');
    if (!pasted) return;

    if (country === 'LK') {
      let clean = pasted.trim()
        .replace(/^(?:\+94|0094)\s*/, '')
        .replace(/\D/g, '');
      if (clean.length > 10) {
        clean = clean.slice(0, 10);
      }
      onChange(clean);
    } else {
      let clean = pasted.trim();
      if (clean.startsWith('+')) {
        const phone = parsePhoneNumberFromString(clean);
        if (phone?.country && phone.country !== country) {
          onCountryChange(phone.country);
        }
        clean = phone?.nationalNumber || clean.replace(/[^\d\s()-]/g, '');
      } else {
        clean = clean.replace(/[^\d\s()-]/g, '');
      }
      onChange(clean.slice(0, 15));
    }
  };

  const placeholder = country === 'LK' ? '0771234567 or 771234567' : (example || 'Contact number');
  const formatHint = country === 'LK'
    ? 'Format: 077 123 4567 (10 digits) or 77 123 4567'
    : `Format: ${example || `+${callingCode} …`}`;

  return (
    <>
      <div className="supplier-phone-input">
        <FilterSelect
          variant="field"
          selectedLabel={
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontWeight: 600, color: '#334155' }}>
              <Phone size={14} style={{ color: '#64748b', flexShrink: 0 }} aria-hidden="true" />
              <span>+{callingCode}</span>
            </span>
          }
          value={country}
          aria-label="Phone country calling code"
          disabled={disabled}
          onChange={(event) => {
            const nextCountry = event.target.value;
            onCountryChange(nextCountry);
            if (nextCountry === 'LK' && displayValue.length > 10) {
              onChange(displayValue.replace(/\D/g, '').slice(0, 10));
            }
          }}
        >
          {countries.map((code) => (
            <option key={code} value={code}>
              {regionNames.of(code)} (+{getCountryCallingCode(code)})
            </option>
          ))}
        </FilterSelect>
        <input
          id={id}
          className="erp-field"
          name={name}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          aria-label="Contact number"
          aria-invalid={Boolean(error)}
          aria-describedby="supplier-phone-help"
          value={displayValue}
          maxLength={country === 'LK' ? 10 : 15}
          placeholder={placeholder}
          disabled={disabled}
          onBlur={onBlur}
          onChange={handleInputChange}
          onPaste={handlePaste}
        />
      </div>
      <small
        id="supplier-phone-help"
        className={error ? 'supplier-field-error' : 'supplier-field-hint'}
        role={error ? 'alert' : undefined}
      >
        {error || formatHint}
      </small>
    </>
  );
}

