import React, { useMemo, useState } from 'react';
import { LoaderCircle, RotateCcw, X } from 'lucide-react';
import CustomerSearch from './CustomerSearch';
import DatePicker from './DatePicker';
import FilterSelect from './FilterSelect';
import './SupplierEditorModal.css';
import './AllocationWorkspace.css';

const REFUND_METHODS = ['Cash', 'Cheque', 'Bank Transfer'];

export default function RefundEditorWorkspace({
  form,
  setForm,
  customers = [],
  saving,
  onClose,
  onSubmit,
}) {
  const [errors, setErrors] = useState({});

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.id) === String(form.customerId)) || null,
    [customers, form.customerId]
  );

  const availableAdvance = Number(selectedCustomer?.advanceBalance || 0);

  const validate = (nextForm) => {
    const nextErrors = {};
    if (!nextForm.customerId && !String(nextForm.customerName || '').trim()) {
      nextErrors.customerName = 'Select a customer.';
    }
    if (!nextForm.amount || Number(nextForm.amount) <= 0) {
      nextErrors.amount = 'Enter a positive refund amount.';
    }
    return nextErrors;
  };

  const change = (field, value) => {
    const nextForm = { ...form, [field]: value };
    setForm(nextForm);
    setErrors((prev) => ({ ...prev, [field]: validate(nextForm)[field] || '' }));
  };

  const handleSelectCustomer = (customer) => {
    const nextForm = {
      ...form,
      customerId: customer ? String(customer.id) : '',
      customerName: customer ? customer.name : '',
    };
    setForm(nextForm);
    setErrors((prev) => ({ ...prev, customerName: '' }));
  };

  const submit = (event) => {
    event.preventDefault();
    if (saving) return;
    const nextErrors = validate(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    onSubmit(event);
  };

  const enteredAmount = Number(form.amount || 0);

  return (
    <div className="supplier-workspace-shell purchasing-no-shadows">
      <div
        className="allocation-workspace supplier-editor supplier-workspace"
        aria-labelledby="refund-editor-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.defaultPrevented && !saving) {
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <header className="allocation-workspace-header">
          <div className="allocation-workspace-title">
            <span className="allocation-title-icon" style={{ backgroundColor: '#fef2f2', color: '#dc2626', borderColor: '#fecaca' }}>
              <RotateCcw size={22} />
            </span>
            <div>
              <h2 className="erp-dialog-title" id="refund-editor-title">
                Process Refund
              </h2>
              <p>Refund customer advance deposits or invoice return credits.</p>
            </div>
          </div>
          <button
            type="button"
            className="purchase-inspection-close allocation-header-close"
            aria-label="Close refund editor"
            disabled={saving}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <form noValidate onSubmit={submit} aria-busy={saving}>
          <div className="allocation-workspace-body">
            <fieldset disabled={saving} className="supplier-editor-fields">
              <div className="supplier-editor-field supplier-editor-wide">
                <CustomerSearch
                  className="payment-customer-search"
                  customers={customers}
                  value={form.customerId || ''}
                  customerName={form.customerName || ''}
                  onChange={(id) => {
                    if (!id) handleSelectCustomer(null);
                  }}
                  onSelectCustomer={handleSelectCustomer}
                  label="Customer *"
                  ariaLabel="Search refund customer"
                  placeholder="Search customer by name, code, phone..."
                  showAddress
                  showContactDetails={false}
                  required
                  disabled={saving}
                />
                {errors.customerName && <small className="supplier-field-error">{errors.customerName}</small>}
              </div>

              <div
                className="supplier-editor-wide"
                aria-label="Customer advance summary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px 16px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid #bfdbfe',
                  backgroundColor: '#eff6ff',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 'var(--erp-text-small)', color: '#1e40af', fontWeight: 600 }}>
                    Available Advance Balance
                  </div>
                  <div style={{ fontSize: 'var(--erp-text-caption)', color: '#3b82f6', marginTop: '2px' }}>
                    {!form.customerId && !selectedCustomer
                      ? 'Select a customer above to view available advance credit.'
                      : availableAdvance > 0
                        ? 'Available for refund payout'
                        : 'No advance balance available'}
                  </div>
                </div>
                <strong
                  style={{
                    fontSize: 'var(--erp-text-section)',
                    fontWeight: 800,
                    color: availableAdvance > 0 ? '#047857' : '#475569',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  LKR {availableAdvance.toFixed(2)}
                </strong>
              </div>

              <div className="supplier-editor-field">
                <span>Payment method</span>
                <FilterSelect
                  id="refund-method"
                  variant="field"
                  searchable={false}
                  matchTriggerWidth
                  aria-label="Refund payment method"
                  value={form.paymentMethod || 'Cash'}
                  onChange={(e) => change('paymentMethod', e.target.value)}
                >
                  {REFUND_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </FilterSelect>
              </div>

              <label className="supplier-editor-field" htmlFor="refund-amount">
                <span>
                  Refund amount (LKR) <span className="supplier-required">*</span>
                </span>
                <input
                  className="erp-field"
                  id="refund-amount"
                  name="amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="0.00"
                  value={form.amount || ''}
                  aria-invalid={Boolean(errors.amount)}
                  onChange={(e) => change('amount', e.target.value)}
                />
                {errors.amount && <small className="supplier-field-error">{errors.amount}</small>}
              </label>

              <div className="supplier-editor-field">
                <span>Refund date</span>
                <DatePicker
                  value={form.paymentDate || ''}
                  onChange={(nextDate) => change('paymentDate', nextDate)}
                  ariaLabel="Refund date"
                  placeholder="Select refund date"
                  disabled={saving}
                />
              </div>

              <label className="supplier-editor-field" htmlFor="refund-reference">
                <span>Reference # (Optional)</span>
                <input
                  className="erp-field"
                  id="refund-reference"
                  name="referenceNumber"
                  placeholder="e.g. Receipt # or Return #"
                  value={form.referenceNumber || ''}
                  onChange={(e) => change('referenceNumber', e.target.value)}
                />
              </label>

              <label className="supplier-editor-field supplier-editor-wide" htmlFor="refund-notes">
                <span>Refund notes / reason</span>
                <textarea
                  className="erp-field"
                  id="refund-notes"
                  name="notes"
                  rows={2}
                  placeholder="Reason for refund..."
                  value={form.notes || ''}
                  onChange={(e) => change('notes', e.target.value)}
                />
              </label>
            </fieldset>

            <aside className="allocation-receipt allocation-inline-review" aria-label="Refund summary">
              <div className="allocation-receipt-heading">
                <span className="allocation-receipt-symbol" style={{ backgroundColor: '#fef2f2', color: '#dc2626', borderColor: '#fecaca' }}>
                  <RotateCcw size={22} />
                </span>
                <h3>Refund summary</h3>
                <p>Check the details before processing.</p>
              </div>
              <div className="allocation-receipt-section">
                <h4>Customer</h4>
                <strong>{form.customerName || '—'}</strong>
                <dl>
                  {selectedCustomer && (selectedCustomer.code || selectedCustomer.customerCode) && (
                    <div>
                      <dt>Customer code</dt>
                      <dd>{selectedCustomer.code || selectedCustomer.customerCode}</dd>
                    </div>
                  )}
                  <div>
                    <dt>Available advance</dt>
                    <dd>LKR {availableAdvance.toFixed(2)}</dd>
                  </div>
                </dl>
              </div>
              <div className="allocation-receipt-section">
                <h4>Refund details</h4>
                <dl>
                  <div>
                    <dt>Method</dt>
                    <dd>{form.paymentMethod || 'Cash'}</dd>
                  </div>
                  <div>
                    <dt>Date</dt>
                    <dd>{form.paymentDate || '—'}</dd>
                  </div>
                  <div>
                    <dt>Reference</dt>
                    <dd>{form.referenceNumber || '—'}</dd>
                  </div>
                  <div>
                    <dt>Refund amount</dt>
                    <dd style={{ color: '#dc2626' }}>LKR {enteredAmount.toFixed(2)}</dd>
                  </div>
                </dl>
              </div>
              <div className="allocation-receipt-notes">
                <h4>Notes / reason</h4>
                <p>{form.notes || '—'}</p>
              </div>
            </aside>
          </div>

          <footer className="allocation-workspace-actions">
            <span>Refund voucher number is generated automatically.</span>
            <div>
              <button type="button" className="allocation-secondary" disabled={saving} onClick={onClose}>
                Cancel
              </button>
              <button
                type="submit"
                className="allocation-primary"
                disabled={saving}
                style={{ backgroundColor: '#dc2626', borderColor: '#b91c1c' }}
              >
                {saving && <LoaderCircle size={15} className="supplier-editor-spinner" />}
                {saving ? 'Processing...' : 'Complete Refund Payout'}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
