import React from 'react';

export default function PickupDetailsFields({form, errors, busy, onChange}) {
  return <div className="pickup-details-fields">
    {[
      ['pickupName', "Pickup person's name", 'Pickup person name', 100],
      ['pickupNic', 'National identity card no. (NIC)', 'Pickup NIC', 12],
      ['pickupVehicleNumber', 'Vehicle number', 'Pickup vehicle number', 50],
    ].map(([key, label, ariaLabel, maxLength]) => <label key={key}>
      <span>{label} *</span>
      <input className="erp-field" type="text" aria-label={ariaLabel} aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `pickup-${key}-error` : undefined} maxLength={maxLength} value={form[key] || ''} disabled={busy} onChange={event=>onChange(key,event.target.value)} />
      {errors[key] && <small id={`pickup-${key}-error`} className="pickup-field-error" role="alert">{errors[key]}</small>}
    </label>)}
    <label><span>Remarks / notes</span><textarea className="erp-field" aria-label="Pickup remarks / notes" maxLength={5000} rows={2} value={form.notes || ''} disabled={busy} onChange={event=>onChange('notes',event.target.value)} style={{ height: 'calc(1.5in - 1.5cm)', minHeight: 'calc(1.5in - 1.5cm)', resize: 'vertical' }}/></label>
    {errors.notes && <small className="pickup-field-error" role="alert">{errors.notes}</small>}
    <p className="pickup-help">Confirm Pickup records the selected invoices as collected.</p>
  </div>;
}
