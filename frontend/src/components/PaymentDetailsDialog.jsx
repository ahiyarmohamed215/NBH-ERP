import React, { useEffect, useRef } from 'react';
import { Ban, Edit2, Printer, X } from 'lucide-react';
import FilterSelect from './FilterSelect';
import StatusBadge from './StatusBadge';
import './DeliveryCompletionWorkspace.css';
import './RecordActions.css';
import './PurchaseInspectionModal.css';
import './MasterDetailsModal.css';

const PAYMENT_METHODS = ['Cash', 'Cheque', 'Bank Transfer'];

export default function PaymentDetailsDialog({
  payment,
  customerAddress = '',
  isEditing = false,
  form,
  setForm,
  saving = false,
  canEdit = false,
  onClose,
  onStartEdit,
  onCancelEdit,
  onSubmit,
  onCancelPayment,
  onPrint,
}) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const node = dialogRef.current;
    if (!node) return undefined;
    if (!node.open) node.showModal();
    return () => {
      if (node.open) node.close();
    };
  }, []);

  if (!payment) return null;

  const isCancelled = ['VOIDED', 'CANCELLED', 'CANCELED'].includes(String(payment.status || '').toUpperCase());
  const entries = Array.isArray(payment.entries) && payment.entries.length > 0 ? payment.entries : [payment];
  const titleText = `${isEditing ? 'Edit Payment' : 'View Payment'} · ${payment.invoiceNo && payment.invoiceNo !== 'DIRECT' ? payment.invoiceNo : (payment.receiptNo || payment.paymentNumber || '—')}`;
  const subtitleText = [payment.customerName, customerAddress].filter(Boolean).join(' · ');

  return (
    <dialog
      ref={dialogRef}
      className="trip-entry-dialog trip-payment-dialog"
      aria-labelledby="payment-details-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        if (!saving) onClose();
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current && !saving) onClose();
      }}
    >
      <header className="onhold-review-header">
        <div className="trip-dialog-heading">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <h2 id="payment-details-dialog-title" className="erp-dialog-title">
              {titleText}
            </h2>
            <StatusBadge status={payment.status} />
          </div>
          {subtitleText ? <p>{subtitleText}</p> : null}
        </div>
        <button
          type="button"
          className="onhold-review-close"
          aria-label="Close payment"
          disabled={saving}
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </header>

      {isEditing ? (
        <>
          <form id="payment-edit-form" className="trip-payment-dialog-form" onSubmit={onSubmit}>
            <dl className="trip-payment-dialog-summary" aria-label="Payment summary">
              <div className="trip-payment-summary-total">
                <dt>Receipt #</dt>
                <dd>{payment.receiptNo || payment.paymentNumber || '—'}</dd>
              </div>
              <div>
                <dt>Invoice #</dt>
                <dd>{payment.invoiceNo || 'Direct'}</dd>
              </div>
              <div>
                <dt>Original amount</dt>
                <dd>LKR {Number(payment.amount || 0).toFixed(2)}</dd>
              </div>
            </dl>

            <fieldset disabled={saving} className="trip-payment-fields">
              <div className="trip-payment-field-group">
                <label htmlFor="payment-edit-method">Payment method</label>
                <FilterSelect
                  id="payment-edit-method"
                  variant="field"
                  searchable={false}
                  matchTriggerWidth
                  aria-label="Payment method"
                  value={form.paymentMethod}
                  required
                  disabled={saving}
                  popupStyle={{ zIndex: 2300 }}
                  onChange={(event) => setForm({ ...form, paymentMethod: event.target.value })}
                >
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </FilterSelect>
              </div>

              <label>
                Amount paid (LKR) *
                <input
                  className="erp-field"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={form.amount}
                  onChange={(event) => setForm({ ...form, amount: event.target.value })}
                />
              </label>

              <label>
                Payment date
                <input
                  className="erp-field"
                  type="date"
                  value={form.paymentDate}
                  onChange={(event) => setForm({ ...form, paymentDate: event.target.value })}
                />
              </label>

              <label className="trip-payment-reference">
                Reference / Notes
                <input
                  className="erp-field"
                  type="text"
                  maxLength={200}
                  placeholder="Cheque #, bank ref, or notes..."
                  value={form.notes}
                  onChange={(event) => setForm({ ...form, notes: event.target.value })}
                />
              </label>
            </fieldset>
          </form>

          <footer className="trip-entry-dialog-footer">
            <button
              type="button"
              className="btn btn-glass erp-button"
              disabled={saving}
              onClick={onCancelEdit}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="payment-edit-form"
              className="btn btn-primary erp-button erp-button-primary"
              disabled={saving}
            >
              {saving ? 'Saving…' : 'Update Payment'}
            </button>
          </footer>
        </>
      ) : (
        <>
          <div className="trip-payment-dialog-form">
            <dl className="trip-payment-dialog-summary" aria-label="Payment amount summary">
              <div className="trip-payment-summary-total">
                <dt>Amount paid</dt>
                <dd>LKR {Number(payment.amount || 0).toFixed(2)}</dd>
              </div>
              <div>
                <dt>Invoice #</dt>
                <dd>{payment.invoiceNo || 'Direct'}</dd>
              </div>
              {payment.deliveryNumber && (
                <div>
                  <dt>Delivery #</dt>
                  <dd>{payment.deliveryNumber}</dd>
                </div>
              )}
              <div>
                <dt>Payment date</dt>
                <dd>{payment.paymentDate ? new Date(payment.paymentDate).toLocaleDateString() : '—'}</dd>
              </div>
            </dl>

            <div className="trip-payment-records-section">
              <h3 className="trip-payment-records-heading">
                {entries.length > 1 ? `Recorded Payments (${entries.length})` : 'Recorded Payment'}
              </h3>
              <ul className="trip-records trip-payment-records-list" aria-label="Recorded payment details">
                {entries.map((entry, idx) => (
                  <li key={entry.id || entry.receiptNo || idx}>
                    <span className="trip-payment-record-info">
                      <span className="trip-payment-record-method">{entry.paymentMethod || 'Cash'}</span>
                      {(entry.receiptNo || entry.notes) && (
                        <small className="trip-payment-record-sub">
                          {[
                            entry.receiptNo ? `Receipt: ${entry.receiptNo}` : '',
                            entry.notes || '',
                          ].filter(Boolean).join(' · ')}
                        </small>
                      )}
                    </span>
                    <strong className="trip-payment-record-amount">
                      LKR {Number(entry.amount || 0).toFixed(2)}
                    </strong>
                    {canEdit && !isCancelled && entries.length > 1 && (
                      <div className="trip-payment-record-actions grn-style-actions">
                        <button
                          type="button"
                          className="erp-table-icon-action"
                          title="Edit this payment entry"
                          aria-label={`Edit ${entry.paymentMethod || 'payment'} entry of LKR ${Number(entry.amount || 0).toFixed(2)}`}
                          onClick={() => onStartEdit(entry)}
                        >
                          <Edit2 size={13} />
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {canEdit && !isCancelled && (
            <div
              className="purchase-inspection-detail-actions record-actions master-details-management supplier-card-actions"
              aria-label="Payment management actions"
            >
              <button
                type="button"
                className="btn btn-glass erp-button"
                onClick={() => onStartEdit(entries[0])}
              >
                <Edit2 size={14} /> Edit Payment
              </button>
              <button
                type="button"
                className="btn btn-glass erp-button purchase-inspection-danger"
                onClick={onCancelPayment}
              >
                <Ban size={14} /> Cancel Payment
              </button>
            </div>
          )}

          <footer className="trip-entry-dialog-footer">
            {onPrint && payment.status !== 'DRAFT' && (
              <button
                type="button"
                className="btn btn-primary erp-button erp-button-primary"
                onClick={onPrint}
              >
                <Printer size={14} /> Print
              </button>
            )}
            <button
              type="button"
              className="btn btn-glass erp-button"
              onClick={onClose}
            >
              Close
            </button>
          </footer>
        </>
      )}
    </dialog>
  );
}
