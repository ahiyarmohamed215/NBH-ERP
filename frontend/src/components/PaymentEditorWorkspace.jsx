import React, { useMemo, useState } from 'react';
import { DollarSign, LoaderCircle, X } from 'lucide-react';
import CustomerSearch from './CustomerSearch';
import DatePicker from './DatePicker';
import FilterSelect from './FilterSelect';
import StatusBadge from './StatusBadge';
import './SupplierEditorModal.css';
import './AllocationWorkspace.css';

const PAYMENT_METHODS = ['Cash', 'Cheque', 'Bank Transfer'];

export default function PaymentEditorWorkspace({
  form,
  setForm,
  customers = [],
  invoices = [],
  editing = false,
  saving,
  onClose,
  onSubmit,
}) {
  const [errors, setErrors] = useState({});

  const selectedCustomer = useMemo(
    () => customers.find((c) => String(c.id) === String(form.customerId)) || null,
    [customers, form.customerId]
  );

  const customerOutstandingInvoices = useMemo(() => {
    if (!form.customerId) return [];
    return invoices.filter(
      (inv) =>
        String(inv.customerId) === String(form.customerId) &&
        Number(inv.balanceAmount || 0) > 0 &&
        inv.deliveryStatus === 'DELIVERED'
    );
  }, [invoices, form.customerId]);

  const outstandingAmount = useMemo(() => {
    if (!form.customerId) return 0;
    if (customerOutstandingInvoices.length > 0) {
      return customerOutstandingInvoices.reduce((sum, inv) => sum + Number(inv.balanceAmount || 0), 0);
    }
    return Number(selectedCustomer?.outstandingBalance || 0);
  }, [form.customerId, customerOutstandingInvoices, selectedCustomer]);

  const advanceBalance = Number(selectedCustomer?.advanceBalance || 0);

  const validate = (nextForm, draft = false) => {
    const nextErrors = {};
    if (!nextForm.customerId && !String(nextForm.customerName || '').trim()) {
      nextErrors.customerName = 'Select a customer.';
    }
    if (!draft && (!nextForm.amount || Number(nextForm.amount) <= 0)) {
      nextErrors.amount = 'Enter a positive payment amount.';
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

  const hasInput = Boolean(
    form.customerId ||
      String(form.customerName || '').trim() ||
      String(form.amount || '').trim() ||
      String(form.notes || '').trim()
  );

  const submit = (event, statusOverride) => {
    event.preventDefault();
    if (saving) return;
    const isDraft = statusOverride === 'DRAFT';
    const nextErrors = validate(form, isDraft);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    onSubmit(event, statusOverride || form.status || 'PAID');
  };

  const currentStatus = form.status || 'PAID';
  const enteredAmount = Number(form.amount || 0);
  const remainingOutstanding = Math.max(0, outstandingAmount - enteredAmount);
  const extraAdvance = form.customerId ? Math.max(0, enteredAmount - outstandingAmount) : 0;

  return (
    <div className="supplier-workspace-shell purchasing-no-shadows">
      <div
        className="allocation-workspace supplier-editor supplier-workspace"
        aria-labelledby="payment-editor-title"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.defaultPrevented && !saving) {
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <header className="allocation-workspace-header">
          <div className="allocation-workspace-title">
            <span className="allocation-title-icon">
              <DollarSign size={23} />
            </span>
            <div>
              <h2 className="erp-dialog-title" id="payment-editor-title">
                {editing ? 'Edit Payment' : 'New Payment'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            className="purchase-inspection-close allocation-header-close"
            aria-label="Close payment editor"
            disabled={saving}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <form noValidate onSubmit={(event) => submit(event)} aria-busy={saving}>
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
                  ariaLabel="Search payment customer"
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
                aria-label="Customer outstanding summary"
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
                    Outstanding Amount
                  </div>
                  <div style={{ fontSize: 'var(--erp-text-caption)', color: '#3b82f6', marginTop: '2px' }}>
                    {!form.customerId && !selectedCustomer
                      ? 'Select a customer above to view their outstanding balance.'
                      : customerOutstandingInvoices.length > 0
                        ? `${customerOutstandingInvoices.length} ${customerOutstandingInvoices.length === 1 ? 'pending invoice' : 'pending invoices'}`
                        : 'No pending invoices'}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  {advanceBalance > 0 && (
                    <span
                      style={{
                        padding: '3px 10px',
                        borderRadius: '9999px',
                        backgroundColor: '#ecfdf5',
                        border: '1px solid #a7f3d0',
                        color: '#047857',
                        fontSize: 'var(--erp-text-caption)',
                        fontWeight: 600,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      Advance: LKR {advanceBalance.toFixed(2)}
                    </span>
                  )}
                  <strong
                    style={{
                      fontSize: 'var(--erp-text-section)',
                      fontWeight: 800,
                      color: outstandingAmount > 0 ? '#1e3a8a' : '#475569',
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    LKR {outstandingAmount.toFixed(2)}
                  </strong>
                </div>
              </div>

              <div className="supplier-editor-field">
                <span>Payment method</span>
                <FilterSelect
                  id="payment-method"
                  variant="field"
                  searchable={false}
                  matchTriggerWidth
                  aria-label="Payment method"
                  value={form.paymentMethod || 'Cash'}
                  onChange={(e) => change('paymentMethod', e.target.value)}
                >
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </FilterSelect>
              </div>

              <label className="supplier-editor-field" htmlFor="payment-amount">
                <span>
                  Amount (LKR) <span className="supplier-required">*</span>
                </span>
                <input
                  className="erp-field"
                  id="payment-amount"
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

              <div className="supplier-editor-field supplier-editor-wide">
                <span>Payment date</span>
                <DatePicker
                  value={form.paymentDate || ''}
                  onChange={(nextDate) => change('paymentDate', nextDate)}
                  ariaLabel="Payment date"
                  placeholder="Select payment date"
                  disabled={saving}
                />
              </div>

              <label className="supplier-editor-field supplier-editor-wide" htmlFor="payment-notes">
                <span>Remarks</span>
                <textarea
                  className="erp-field"
                  id="payment-notes"
                  name="notes"
                  rows={2}
                  placeholder="Payment remarks or reference..."
                  value={form.notes || ''}
                  onChange={(e) => change('notes', e.target.value)}
                />
              </label>
            </fieldset>

            <aside className="allocation-receipt allocation-inline-review" aria-label="Payment summary">
              <div className="allocation-receipt-heading">
                <span className="allocation-receipt-symbol">
                  <DollarSign size={23} />
                </span>
                <h3>Payment summary</h3>
                <p>Check the details before saving.</p>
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
                  {editing && (
                    <div>
                      <dt>Status</dt>
                      <dd>
                        <StatusBadge status={currentStatus} />
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>Outstanding</dt>
                    <dd>LKR {outstandingAmount.toFixed(2)}</dd>
                  </div>
                  {advanceBalance > 0 && (
                    <div>
                      <dt>Available advance</dt>
                      <dd>LKR {advanceBalance.toFixed(2)}</dd>
                    </div>
                  )}
                </dl>
              </div>
              <div className="allocation-receipt-section">
                <h4>Payment details</h4>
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
                    <dt>Amount</dt>
                    <dd>LKR {enteredAmount.toFixed(2)}</dd>
                  </div>
                  <div>
                    <dt>Remaining outstanding</dt>
                    <dd>LKR {remainingOutstanding.toFixed(2)}</dd>
                  </div>
                  {extraAdvance > 0 && (
                    <div>
                      <dt>Advance credit</dt>
                      <dd>LKR {extraAdvance.toFixed(2)}</dd>
                    </div>
                  )}
                </dl>
              </div>
              <div className="allocation-receipt-notes">
                <h4>Remarks</h4>
                <p>{form.notes || '—'}</p>
              </div>
            </aside>
          </div>

          <footer className="allocation-workspace-actions">
            <span>Receipt number is generated automatically.</span>
            <div>
              <button type="button" className="allocation-secondary" disabled={saving} onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="allocation-secondary"
                disabled={saving || !hasInput}
                onClick={(event) => submit(event, 'DRAFT')}
              >
                Save draft
              </button>
              <button type="submit" className="allocation-primary" disabled={saving}>
                {saving && <LoaderCircle size={15} className="supplier-editor-spinner" />}
                {saving ? 'Saving...' : 'Save Payment'}
              </button>
            </div>
          </footer>
        </form>
      </div>
    </div>
  );
}
