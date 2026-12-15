import React, { useEffect, useRef, useState } from 'react';
import { LoaderCircle, Truck, X } from 'lucide-react';
import FilterSelect from './FilterSelect';
import StaffSearch from './StaffSearch';
import StatusBadge from './StatusBadge';
import { numberError } from '../utils/purchasingValidation';
import './SupplierEditorModal.css';
import './AllocationWorkspace.css';
import './PurchaseProductSearch.css';

export default function DeliveryVehicleWorkspace({
  form,
  setForm,
  employees = [],
  staffLoading = false,
  staffError = '',
  onRetryStaff,
  busy,
  onClose,
  onSave,
}) {
  const [error, setError] = useState('');
  const [showRequired, setShowRequired] = useState(false);
  const formRef = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    formRef.current?.elements.namedItem('vehicleNumber')?.focus();
    return () => previous?.focus?.();
  }, []);

  const missing = (key) => showRequired && !String(form[key] ?? '').trim();
  const requiredLabel = (key) =>
    missing(key) ? (
      <small role="alert" className="supplier-field-error">
        Required
      </small>
    ) : null;

  const isDraft = form.id && form.status === 'DRAFT';
  const hasInput = ['vehicleNumber', 'model', 'vehicleType', 'notes', 'capacityKg', 'assignedStaffId'].some((key) =>
    String(form[key] ?? '').trim()
  );

  const submit = (event, draft = false) => {
    event.preventDefault();
    if (busy) return;
    setShowRequired(!draft);
    const invalid = form.capacityKg ? numberError(form.capacityKg, 'Capacity', { decimals: 2 }) : '';
    const missingRequired = !draft && ['vehicleNumber', 'model', 'vehicleType', 'assignedStaffId'].some((key) => !String(form[key] ?? '').trim());
    const message = invalid || (draft && !hasInput ? 'Fill at least one input before saving a vehicle draft.' : '');
    setError(message);
    if (!message && !missingRequired) onSave(event, draft);
  };

  const change = (key, value) => {
    if (key === 'capacityKg' && !/^\d*(?:\.\d{0,2})?$/.test(value)) return;
    setForm((previous) => ({ ...previous, [key]: value }));
    setError('');
  };

  const assignedStaffLabel = (() => {
    if (!form.assignedStaffId) return '';
    const staff = employees.find((item) => String(item.id) === String(form.assignedStaffId));
    const staffName = staff?.fullName || staff?.name || staff?.username || form.assignedStaffName || '';
    if (!staff) return staffName;
    const role = (staff.roles || [])
      .map((r) =>
        String(typeof r === 'string' ? r : r.name || '')
          .replace(/^ROLE_/, '')
          .replace(/_/g, ' ')
          .toLowerCase()
          .replace(/\b\w/g, (l) => l.toUpperCase())
      )
      .filter(Boolean)
      .join(', ');
    return role ? `${staffName} (${role})` : staffName;
  })();

  return (
    <div className="supplier-workspace-shell purchasing-no-shadows" style={{ flex: 1, minWidth: 0 }}>
      <div
        className="allocation-workspace supplier-editor supplier-workspace"
        aria-labelledby="vehicle-editor-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.defaultPrevented && !busy) {
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <header className="allocation-workspace-header">
          <div className="allocation-workspace-title">
            <span className="allocation-title-icon">
              <Truck size={23} />
            </span>
            <div>
              <h2 className="erp-dialog-title" id="vehicle-editor-title">
                {form.id ? 'Edit Vehicle' : 'New Vehicle'}
              </h2>
              {form.id && form.vehicleNumber && <p>{form.vehicleNumber}</p>}
            </div>
          </div>
          <button
            type="button"
            className="purchase-inspection-close allocation-header-close"
            aria-label="Close vehicle editor"
            disabled={busy}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <form ref={formRef} aria-label={form.id ? 'Edit vehicle' : 'New vehicle'} noValidate onSubmit={(event) => submit(event, Boolean(isDraft))} aria-busy={busy}>
          <div className="allocation-workspace-body">
            <fieldset disabled={busy} className="supplier-editor-fields">
              <label className="supplier-editor-field" htmlFor="vehicle-number">
                <span>
                  Plate number <span className="supplier-required">*</span>
                </span>
                <input
                  className="erp-field"
                  id="vehicle-number"
                  name="vehicleNumber"
                  aria-label="Plate number *"
                  aria-invalid={Boolean(missing('vehicleNumber'))}
                  required
                  placeholder="e.g. WP-CAB-1234"
                  value={form.vehicleNumber ?? ''}
                  onChange={(event) => change('vehicleNumber', event.target.value)}
                />
                {requiredLabel('vehicleNumber')}
              </label>

              <label className="supplier-editor-field" htmlFor="vehicle-model">
                <span>
                  Vehicle model <span className="supplier-required">*</span>
                </span>
                <input
                  className="erp-field"
                  id="vehicle-model"
                  name="model"
                  aria-label="Vehicle model *"
                  aria-invalid={Boolean(missing('model'))}
                  required
                  placeholder="e.g. Isuzu Elf"
                  value={form.model ?? ''}
                  onChange={(event) => change('model', event.target.value)}
                />
                {requiredLabel('model')}
              </label>

              <div className="supplier-editor-field">
                <span>
                  Vehicle type <span className="supplier-required">*</span>
                </span>
                <FilterSelect
                  variant="field"
                  searchable={false}
                  matchTriggerWidth
                  aria-label="Vehicle type"
                  value={form.vehicleType || ''}
                  onChange={(event) => change('vehicleType', event.target.value)}
                >
                  <option value="">Select vehicle type</option>
                  {['LORRY', 'TRUCK', 'THREEWHEEL', 'VAN'].map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </FilterSelect>
                {requiredLabel('vehicleType')}
              </div>

              <label className="supplier-editor-field" htmlFor="vehicle-capacity">
                <span>Capacity (kg)</span>
                <input
                  className="erp-field"
                  id="vehicle-capacity"
                  name="capacityKg"
                  type="text"
                  inputMode="decimal"
                  aria-label="Capacity (kg)"
                  placeholder="e.g. 1500"
                  value={form.capacityKg ?? ''}
                  onChange={(event) => change('capacityKg', event.target.value)}
                />
              </label>

              <div className="supplier-editor-field supplier-editor-wide">
                <StaffSearch
                  staff={employees}
                  value={form.assignedStaffId || ''}
                  onChange={(value) => change('assignedStaffId', value)}
                  disabled={busy}
                  label="Responsible staff *"
                  showDetails={false}
                  showRoles
                  loading={staffLoading}
                  error={staffError}
                  onRetry={onRetryStaff}
                  placeholder="Search staff"
                />
                {requiredLabel('assignedStaffId')}
                <small className="supplier-field-hint">Responsible for maintenance. Required before activation.</small>
              </div>

              <label className="supplier-editor-field supplier-editor-wide" htmlFor="vehicle-notes">
                <span>Remarks / notes</span>
                <textarea
                  className="erp-field"
                  id="vehicle-notes"
                  name="notes"
                  rows={2}
                  aria-label="Vehicle notes"
                  placeholder="Additional vehicle notes"
                  value={form.notes || ''}
                  onChange={(event) => change('notes', event.target.value)}
                />
              </label>

              {error && (
                <small role="alert" className="supplier-field-error supplier-editor-wide">
                  {error}
                </small>
              )}
            </fieldset>

            <aside className="allocation-receipt allocation-inline-review" aria-label="Vehicle summary">
              <div className="allocation-receipt-heading">
                <span className="allocation-receipt-symbol">
                  <Truck size={23} />
                </span>
                <h3>Vehicle summary</h3>
                <p>Check the details before saving.</p>
              </div>
              <div className="allocation-receipt-section">
                <h4>Vehicle</h4>
                <strong>{form.vehicleNumber || '—'}</strong>
                <dl>
                  {form.id && (
                    <div>
                      <dt>Status</dt>
                      <dd>
                        <StatusBadge status={form.status || 'AVAILABLE'} />
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>Vehicle model</dt>
                    <dd>{form.model || '—'}</dd>
                  </div>
                  <div>
                    <dt>Vehicle type</dt>
                    <dd>{form.vehicleType || '—'}</dd>
                  </div>
                </dl>
              </div>
              <div className="allocation-receipt-section">
                <h4>Assignment &amp; capacity</h4>
                <dl>
                  <div>
                    <dt>Capacity (kg)</dt>
                    <dd>{form.capacityKg || '—'}</dd>
                  </div>
                  <div>
                    <dt>Responsible staff</dt>
                    <dd>{assignedStaffLabel || '—'}</dd>
                  </div>
                </dl>
              </div>
              <div className="allocation-receipt-notes">
                <h4>Remarks / notes</h4>
                <p>{form.notes || 'No notes entered'}</p>
              </div>
            </aside>
          </div>

          <footer className="allocation-workspace-actions">
            <span>
              {isDraft
                ? 'Draft vehicles can only be edited or deleted.'
                : form.id
                  ? 'Change vehicle status from the details popup.'
                  : 'New vehicles start as Available. Save a draft to finish later.'}
            </span>
            <div>
              <button type="button" className="allocation-secondary" disabled={busy} onClick={onClose}>
                Cancel
              </button>
              {!form.id && (
                <button type="button" className="allocation-secondary" disabled={busy || !hasInput} onClick={(event) => submit(event, true)}>
                  Save draft
                </button>
              )}
              <button type="submit" className="allocation-primary" disabled={busy}>
                {busy && <LoaderCircle size={15} className="supplier-editor-spinner" />}
                {busy ? 'Saving...' : isDraft ? 'Save draft' : form.id ? 'Save changes' : 'Save Vehicle'}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
