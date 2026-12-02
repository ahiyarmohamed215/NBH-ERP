import React from 'react';

export default function PickupDetailsFields({form, errors, busy, onChange}) {
  return <div className="pickup-details-fields">
    {[
      ['pickupName', "Pickup person's name", 'Pickup person name', 100],
      ['pickupNic', 'National identity card no. (NIC)', 'Pickup NIC', 12],
      ['pickupVehicleNumber', 'Vehicle number', 'Pickup vehicle number', 50],
    ].map(([key, label, ariaLabel, maxLength]) => <label key={key}>
      <span className="delivery-field-label-row">
        <span>{label} *</span>
        {errors[key] && <small id={`pickup-${key}-error`} className="pickup-field-error delivery-field-inline-error" role="alert">{errors[key]}</small>}
      </span>
      <input className="erp-field" type="text" aria-label={ariaLabel} aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `pickup-${key}-error` : undefined} maxLength={maxLength} value={form[key] || ''} disabled={busy} onChange={event=>onChange(key,event.target.value)} />
    </label>)}
    <label>
      <span className="delivery-field-label-row">
        <span>Remarks / notes</span>
        {errors.notes && <small className="pickup-field-error delivery-field-inline-error" role="alert">{errors.notes}</small>}
      </span>
      <textarea className="erp-field" aria-label="Pickup remarks / notes" maxLength={5000} rows={2} value={form.notes || ''} disabled={busy} onChange={event=>onChange('notes',event.target.value)} style={{ height: 'calc(1.5in - 1.5cm)', minHeight: 'calc(1.5in - 1.5cm)', resize: 'vertical' }}/>
    </label>
  </div>;
}
