import React, { useId } from 'react';
import './DeletionReasonField.css';

export default function DeletionReasonField({ reason, onChange, showError, busy, label = 'record', autoFocus = false }) {
  const errorId = useId();
  return <label className="deletion-reason-field">
    <span>Reason for deletion <span className="deletion-reason-required">*</span></span>
    <textarea className="erp-field" aria-label="Deletion reason" autoFocus={autoFocus}
      aria-invalid={Boolean(showError)} aria-describedby={showError ? errorId : undefined}
      maxLength={1000} rows={3} value={reason} disabled={busy}
      onChange={event => onChange(event.target.value)}
      placeholder={`Explain why this ${label.toLowerCase()} is being deleted...`} />
    {showError && <small id={errorId} className="deletion-reason-error" role="alert">Enter a reason for deleting this {label.toLowerCase()}.</small>}
  </label>;
}
