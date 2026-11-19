import React, { useState, useEffect, useRef } from 'react';
import { X, Plus, Trash2, Check, Truck, AlertTriangle } from 'lucide-react';
import { hasPermission } from '../utils/moduleAccess';
import { tripReconciliationSummaries, reconciliationPayload } from '../utils/deliveryReconciliation';
import './DeliveryCompletionWorkspace.css';
import StatusBadge from './StatusBadge';

const money = value =>
  `LKR ${Number(value || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function DeliveryCompletionWorkspace({ preview, user, busy, error, onClose, onSubmit }) {
  const livePreview=preview;

  const rows = livePreview.invoices || [];

  const dialog = useRef(null);
  const latestClose = useRef(onClose);
  latestClose.current = onClose;

  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.querySelector('button')?.focus();
    return () => previous?.isConnected && previous.focus();
  }, []);

  useEffect(() => {
    const handler = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!busy) latestClose.current();
      }
      if (event.key === 'Tab') {
        const controls = [
          ...dialog.current.querySelectorAll(
            'button:not(:disabled),input:not(:disabled),select:not(:disabled)'
          ),
        ];
        if (!controls.length) return;
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [busy]);

  const [active, setActive] = useState(rows[0]?.invoice.id);
  const [entries, setEntries] = useState(() =>
    Object.fromEntries(
      rows.map(row => [
        row.invoice.id,
        { returns: {}, payments: [], returnReason: '', reviewed: false },
      ])
    )
  );

  const [returnTime, setReturnTime] = useState(() =>
    new Date()
      .toLocaleString('sv-SE', { timeZone: 'Asia/Colombo' })
      .slice(0, 16)
      .replace(' ', 'T')
  );
  const [odometer, setOdometer] = useState('');
  const [notes, setNotes] = useState('');
  const [handedBack, setHandedBack] = useState(false);
  const needsHandBack = Boolean(livePreview.trip.rejectedReturns?.length);

  const update = (id, patch) =>
    setEntries(previous => ({
      ...previous,
      [id]: { ...previous[id], ...patch, reviewed: false },
    }));

  const summaries = tripReconciliationSummaries(rows, entries);
  const row = rows.find(item => item.invoice.id === active);
  const entry = entries[active];
  const summary = row ? summaries[row.invoice.id] : null;

  const totals = rows.reduce(
    (sum, row) => {
      const value = summaries[row.invoice.id];
      return {
        returned: sum.returned + value.returned,
        collected: sum.collected + value.collected,
        outstanding: sum.outstanding + value.outstanding,
      };
    },
    { returned: 0, collected: 0, outstanding: 0 }
  );

  const methods = Object.values(entries)
    .flatMap(entry => entry.payments)
    .reduce(
      (sum, payment) => ({
        ...sum,
        [payment.method]: (sum[payment.method] || 0) + Number(payment.amount || 0),
      }),
      {}
    );

  const canPay = hasPermission(user, 'PAYMENT_CREATE');

  const allReviewed =
    rows.length > 0 &&
    rows.every(row => entries[row.invoice.id].reviewed && !summaries[row.invoice.id].invalid);
  const timeInvalid =
    !returnTime ||
    (preview.trip.departureTime && returnTime < preview.trip.departureTime.slice(0, 16));
  const odoInvalid =
    odometer !== '' &&
    (!/^\d+(?:\.\d)?$/.test(odometer) ||
      Number(odometer) < Number(preview.trip.startOdometer || 0));

  const reviewedCount = rows.filter(item => entries[item.invoice.id].reviewed).length;

  return (
    <div className="delivery-completion-backdrop">
      <section
        ref={dialog}
        className="grn-page grn-form delivery-completion delivery-completion-workspace"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delivery-completion-title"
      >
        {/* Top Header — Exact GRN View Style */}
        <header className="delivery-completion-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div className="delivery-header-icon-box">
              <Truck size={20} />
            </div>
            <div>
              <h2
                id="delivery-completion-title"
                className="erp-dialog-title"
                style={{
                  color: '#0f172a',
                  margin: 0,
                  fontSize: '1.15rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                Complete Delivery — {preview.trip.deliveryNumber}
              </h2>
              <p
                style={{
                  fontSize: 'var(--erp-text-small)',
                  color: '#64748b',
                  margin: '1px 0 0 0',
                }}
              >
                Inward trip reconciliation — invoice review and payment verification
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <button
              type="button"
              className="erp-table-icon-action"
              aria-label="Close delivery reconciliation"
              disabled={busy}
              onClick={onClose}
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#64748b',
              }}
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* Main Body Workspace */}
        <div className="grn-form-body">
          <div className="grn-form-content">
            <div className="grn-workspace delivery-workspace">
              {/* Left Column: Delivery Invoices Queue & Finish Trip Inputs */}
              <aside className="grn-entry delivery-entry" aria-label="Trip invoices">
                {/* 1. Invoices List Card */}
                <div className="delivery-card">
                  <div className="completion-list-heading">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: '6px',
                      }}
                    >
                      <h3
                        style={{
                          margin: 0,
                          fontSize: 'var(--erp-text-body)',
                          fontWeight: 700,
                          color: '#1e293b',
                        }}
                      >
                        Trip Invoices
                      </h3>
                      <span
                        style={{
                          fontSize: 'var(--erp-text-caption)',
                          fontWeight: 600,
                          color: '#0284c7',
                          background: '#e0f2fe',
                          padding: '2px 8px',
                          borderRadius: '4px',
                        }}
                      >
                        {reviewedCount} / {rows.length} reviewed
                      </span>
                    </div>
                    <progress
                      aria-label="Invoice review progress"
                      value={reviewedCount}
                      max={rows.length || 1}
                    />
                  </div>

                  <div
                    className="delivery-invoice-list"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      marginTop: '10px',
                    }}
                  >
                    {rows.map(item => {
                      const val = summaries[item.invoice.id];
                      const isReviewed = entries[item.invoice.id].reviewed;
                      const isActive = active === item.invoice.id;
                      return (
                        <button
                          type="button"
                          key={item.invoice.id}
                          className={`completion-invoice ${isActive ? 'active' : ''}`}
                          aria-pressed={isActive}
                          data-reviewed={isReviewed}
                          onClick={() => setActive(item.invoice.id)}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              width: '100%',
                            }}
                          >
                            <strong
                              style={{
                                color: isActive ? '#0284c7' : '#0f172a',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                              }}
                            >
                              {item.invoice.invoiceNumber}
                              {isReviewed && <Check size={14} style={{ color: '#16a34a' }} />}
                            </strong>
                            <span
                              className={`erp-badge ${
                                isReviewed ? 'erp-badge-success' : 'erp-badge-neutral'
                              }`}
                              style={{ fontSize: '10px', padding: '1px 6px' }}
                            >
                              {isReviewed ? 'Reviewed' : 'Needs review'}
                            </span>
                          </div>
                          <span
                            style={{
                              fontSize: 'var(--erp-text-small)',
                              fontWeight: 600,
                              color: '#334155',
                            }}
                          >
                            {item.invoice.customerName}
                          </span>
                          {item.invoice.customerAddress && (
                            <small
                              style={{
                                fontSize: '11px',
                                color: '#64748b',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {item.invoice.customerAddress}
                            </small>
                          )}
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              marginTop: '4px',
                              fontSize: 'var(--erp-text-caption)',
                            }}
                          >
                            <span style={{ color: '#64748b' }}>Outstanding:</span>
                            <strong
                              style={{ color: val.outstanding > 0 ? '#b91c1c' : '#16a34a' }}
                            >
                              {money(val.outstanding)}
                            </strong>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Finish Delivery Parameters Card */}
                <div className="delivery-card">
                  <h3
                    style={{
                      margin: '0 0 10px 0',
                      fontSize: 'var(--erp-text-body)',
                      fontWeight: 700,
                      color: '#1e293b',
                    }}
                  >
                    Finish Delivery
                  </h3>
                  <div
                    className="completion-trip-fields"
                    style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}
                  >
                    <label>
                      Return Time *
                      <input
                        className="erp-field input-glass"
                        type="datetime-local"
                        aria-label="Trip return time"
                        value={returnTime}
                        disabled={busy}
                        onChange={event => setReturnTime(event.target.value)}
                      />
                    </label>
                    <label>
                      End Odometer
                      <input
                        className="erp-field input-glass"
                        aria-label="Trip end odometer"
                        inputMode="decimal"
                        placeholder={`Start: ${preview.trip.startOdometer || 0} km`}
                        value={odometer}
                        disabled={busy}
                        onChange={event => setOdometer(event.target.value)}
                      />
                    </label>
                    <label>
                      Notes
                      <input
                        className="erp-field input-glass"
                        placeholder="Trip notes or delivery remarks"
                        value={notes}
                        disabled={busy}
                        onChange={event => setNotes(event.target.value)}
                      />
                    </label>
                  </div>
                </div>

              </aside>

              {/* Right Column: Active Invoice Document & Reconciliation */}
              <main className="grn-items delivery-items" aria-label="Active invoice details">
                {Boolean(livePreview.trip.rejectedReturns?.length) && (
                  <section
                    className="completion-action-section delivery-card"
                    style={{
                      background: '#fff1f2',
                      border: '1px solid #fecaca',
                    }}
                  >
                    <h3
                      style={{
                        margin: '0 0 4px 0',
                        fontSize: 'var(--erp-text-body)',
                        color: '#991b1b',
                        fontWeight: 700,
                      }}
                    >
                      Rejected goods to return to customers
                    </h3>
                    <p
                      className="completion-hint"
                      style={{ margin: '0 0 8px 0', color: '#7f1d1d' }}
                    >
                      Included on this trip. Confirm handing these back before finishing delivery.
                    </p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      {livePreview.trip.rejectedReturns.map(record => (
                        <div
                          className="completion-recorded-return"
                          key={record.id}
                          style={{
                            background: '#ffffff',
                            border: '1px solid #fca5a5',
                          }}
                        >
                          <strong style={{ color: '#991b1b' }}>
                            {record.returnNumber} · {record.customerName}
                          </strong>
                          <span>
                            {record.invoiceNumber} · {record.invoiceDate}
                          </span>
                          {record.items.map(item => (
                            <small key={item.id}>
                              {item.productName} · Qty {item.quantity} · {item.reason}
                            </small>
                          ))}
                        </div>
                      ))}
                    </div>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        marginTop: '10px',
                        cursor: 'pointer',
                        fontSize: 'var(--erp-text-caption)',
                        fontWeight: 600,
                        color: '#991b1b',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={handedBack}
                        disabled={busy}
                        onChange={event => setHandedBack(event.target.checked)}
                      />
                      Rejected goods handed back to customers
                    </label>
                  </section>
                )}

                {!row && (
                  <p role="status" className="delivery-card" style={{ color: '#64748b' }}>
                    No invoices are available for this delivery. Close this page and check the
                    delivery manifest.
                  </p>
                )}

                {row && (
                  <>
                    {/* 1. Active Invoice Heading Bar */}
                    <div className="delivery-active-invoice-bar">
                      <div className="completion-invoice-heading">
                        <h2>{row.invoice.invoiceNumber}</h2>
                        <p>
                          {row.invoice.customerName} ·{' '}
                          {row.invoice.customerAddress || 'No address specified'}
                        </p>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span
                          style={{
                            fontSize: 'var(--erp-text-caption)',
                            color: '#475569',
                            fontWeight: 600,
                          }}
                        >
                          Current Balance:
                        </span>
                        <strong
                          style={{
                            fontSize: '1rem',
                            color: '#0284c7',
                            background: '#e0f2fe',
                            padding: '4px 10px',
                            borderRadius: '6px',
                          }}
                        >
                          {money(row.invoice.balanceAmount)}
                        </strong>
                      </div>
                    </div>

                    {/* 2. Invoiced Items Table */}
                    <div className="delivery-card" style={{ padding: '12px' }}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '8px',
                        }}
                      >
                        <span
                          style={{
                            fontSize: 'var(--erp-text-body)',
                            fontWeight: 700,
                            color: '#1e293b',
                          }}
                        >
                          Invoice items ({(row.invoice.items || []).length})
                        </span>
                        <span
                          className="completion-hint"
                          style={{
                            margin: 0,
                            background: '#f1f5f9',
                            padding: '2px 8px',
                            borderRadius: '4px',
                          }}
                        >
                          Invoice {rows.findIndex(item => item.invoice.id === active) + 1} of{' '}
                          {rows.length}
                        </span>
                      </div>

                      <div
                        className="grn-table-scroll erp-table-scroll erp-table-frame"
                        style={{ maxHeight: '200px' }}
                      >
                        <table
                          className="glass-table erp-table"
                          style={{ margin: 0, width: '100%' }}
                        >
                          <thead>
                            <tr>
                              <th className="erp-table-heading" style={{ textAlign: 'left' }}>
                                Product
                              </th>
                              <th
                                className="erp-table-heading grn-number"
                                style={{ textAlign: 'right' }}
                              >
                                Quantity
                              </th>
                              <th
                                className="erp-table-heading grn-number"
                                style={{ textAlign: 'right' }}
                              >
                                Unit price
                              </th>
                              <th
                                className="erp-table-heading grn-number"
                                style={{ textAlign: 'right' }}
                              >
                                Total
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {(!row.invoice.items || row.invoice.items.length === 0) && (
                              <tr>
                                <td colSpan="4" className="grn-empty erp-table-cell">
                                  No items in this invoice.
                                </td>
                              </tr>
                            )}
                            {(row.invoice.items || []).map((item, index) => (
                              <tr key={item.id || index}>
                                <td className="erp-table-cell">
                                  <strong style={{ color: '#0f172a', display: 'block' }}>
                                    {item.productName}
                                  </strong>
                                  <small style={{ color: '#64748b', fontSize: '11px' }}>
                                    {item.productSku}
                                  </small>
                                </td>
                                <td
                                  className="erp-table-cell grn-number"
                                  style={{ textAlign: 'right', fontWeight: 600 }}
                                >
                                  {item.quantity}
                                </td>
                                <td
                                  className="erp-table-cell grn-number"
                                  style={{ textAlign: 'right' }}
                                >
                                  {money(item.unitPrice)}
                                </td>
                                <td
                                  className="erp-table-cell grn-number"
                                  style={{ textAlign: 'right', fontWeight: 700 }}
                                >
                                  {money(item.totalPrice)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* 4. Payments Collected Section */}
                    <section className="completion-action-section delivery-card">
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: '8px',
                          flexWrap: 'wrap',
                          gap: '8px',
                        }}
                      >
                        <div>
                          <h3
                            style={{
                              margin: 0,
                              fontSize: 'var(--erp-text-body)',
                              fontWeight: 700,
                              color: '#1e293b',
                            }}
                          >
                            Payments Collected
                          </h3>
                          <p
                            className="completion-hint"
                            style={{ margin: '2px 0 0 0' }}
                          >
                            Record cash, cheque, or bank transfers received for this invoice.
                          </p>
                        </div>
                        <button
                          type="button"
                          className="erp-button"
                          disabled={busy || !canPay}
                          onClick={() =>
                            update(active, {
                              payments: [
                                ...entry.payments,
                                { method: 'CASH', amount: '', reference: '' },
                              ],
                            })
                          }
                          style={{
                            padding: '6px 12px',
                            backgroundColor: '#ffffff',
                            border: '1px solid #cbd5e1',
                            borderRadius: '6px',
                            color: '#16a34a',
                            fontWeight: 600,
                            fontSize: 'var(--erp-text-small)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            cursor: 'pointer',
                          }}
                        >
                          <Plus size={14} /> Add Payment
                        </button>
                      </div>

                      {!entry.payments.length && (
                        <p
                          className="completion-hint"
                          style={{ margin: '4px 0', color: '#94a3b8' }}
                        >
                          No new payment recorded. Any remaining balance stays outstanding.
                        </p>
                      )}

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                        {entry.payments.map((payment, index) => (
                          <div className="completion-payment" key={index}>
                            <label>
                              Method
                              <select
                                className="erp-field input-glass"
                                aria-label={`Payment method ${index + 1}`}
                                value={payment.method}
                                disabled={busy}
                                onChange={event =>
                                  update(active, {
                                    payments: entry.payments.map((p, i) =>
                                      i === index ? { ...p, method: event.target.value } : p
                                    ),
                                  })
                                }
                              >
                                {['CASH', 'CHEQUE', 'BANK_TRANSFER', 'CARD', 'ONLINE'].map(
                                  method => (
                                    <option key={method} value={method}>
                                      {method.replaceAll('_', ' ')}
                                    </option>
                                  )
                                )}
                              </select>
                            </label>
                            <label>
                              Amount
                              <input
                                className="erp-field input-glass"
                                aria-label={`Payment amount ${index + 1}`}
                                inputMode="decimal"
                                placeholder="0.00"
                                value={payment.amount}
                                disabled={busy}
                                onChange={event =>
                                  update(active, {
                                    payments: entry.payments.map((p, i) =>
                                      i === index ? { ...p, amount: event.target.value } : p
                                    ),
                                  })
                                }
                              />
                            </label>
                            <label>
                              Reference{payment.method !== 'CASH' ? ' *' : ''}
                              <input
                                className="erp-field input-glass"
                                aria-label={`Payment reference ${index + 1}`}
                                placeholder={
                                  payment.method === 'CHEQUE'
                                    ? 'Cheque # & bank'
                                    : payment.method === 'CASH'
                                    ? 'Optional note'
                                    : 'Transfer reference #'
                                }
                                value={payment.reference}
                                disabled={busy}
                                onChange={event =>
                                  update(active, {
                                    payments: entry.payments.map((p, i) =>
                                      i === index ? { ...p, reference: event.target.value } : p
                                    ),
                                  })
                                }
                              />
                            </label>
                            <button
                              type="button"
                              className="erp-table-icon-action"
                              aria-label={`Remove payment ${index + 1}`}
                              disabled={busy}
                              onClick={() =>
                                update(active, {
                                  payments: entry.payments.filter((_, i) => i !== index),
                                })
                              }
                              style={{
                                width: '36px',
                                height: '36px',
                                borderRadius: '6px',
                                border: '1px solid #cbd5e1',
                                background: '#ffffff',
                                color: '#e11d48',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        ))}
                      </div>

                      {!canPay && (
                        <p className="completion-hint">
                          Payment Create permission is required to record collections.
                        </p>
                      )}
                      {summary.discountRemoved > 0 && (
                        <p className="completion-cash-note">
                          Cash discount removed because a non-cash payment is recorded. Invoice
                          increases by {money(summary.discountRemoved)}.
                        </p>
                      )}
                    </section>

                    {/* 5. Active Invoice Settlement Summary & Confirm */}
                    <div className="completion-summary">
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
                        <span>
                          Collected
                          <strong style={{ color: '#16a34a' }}>{money(summary.collected)}</strong>
                        </span>
                        <span>
                          Advance Applied
                          <strong>{money(summary.advanceUsed)}</strong>
                        </span>
                        <span>
                          Excess to Advance
                          <strong style={{ color: '#0284c7' }}>{money(summary.advance)}</strong>
                        </span>
                        <span>
                          Remaining Balance
                          <strong
                            style={{
                              color: summary.outstanding > 0 ? '#b91c1c' : '#16a34a',
                            }}
                          >
                            {money(summary.outstanding)}
                          </strong>
                        </span>
                      </div>

                      <button
                        type="button"
                        className="erp-button erp-button-primary"
                        disabled={
                          busy || summary.invalid
                        }
                        onClick={() => {
                          setEntries(previous => ({
                            ...previous,
                            [active]: { ...previous[active], reviewed: true },
                          }));
                          const next = rows.find(
                            item => item.invoice.id !== active && !entries[item.invoice.id].reviewed
                          );
                          if (next) setActive(next.invoice.id);
                        }}
                        style={{
                          padding: '8px 18px',
                          borderRadius: '6px',
                          backgroundColor: '#0284c7',
                          color: '#ffffff',
                          fontWeight: 600,
                          fontSize: 'var(--erp-text-button)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          cursor: 'pointer',
                          border: 'none',
                        }}
                      >
                        <Check size={15} />
                        {entry.reviewed ? 'Reviewed' : 'Confirm Invoice'}
                      </button>
                    </div>

                    {summary.invalid && (
                      <p className="completion-error" role="alert">
                        Check payment amounts and references.
                        Excess collections will be saved as a customer advance.
                      </p>
                    )}
                  </>
                )}
              </main>
            </div>
          </div>
        </div>

        {/* Pinned Bottom Actions Bar — Exact GRN View Style */}
        <footer className="grn-form-actions delivery-form-actions">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div className="completion-trip-summary">
              <span>
                Total Collected <b>{money(totals.collected)}</b>
              </span>
              <span>
                Outstanding{' '}
                <b style={{ color: totals.outstanding > 0 ? '#b91c1c' : '#16a34a' }}>
                  {money(totals.outstanding)}
                </b>
              </span>
              {Object.entries(methods).map(([method, value]) => (
                <span
                  key={method}
                  style={{
                    background: '#f1f5f9',
                    padding: '2px 8px',
                    borderRadius: '4px',
                    fontSize: '11px',
                    color: '#475569',
                  }}
                >
                  {method.replaceAll('_', ' ')} <b>{money(value)}</b>
                </span>
              ))}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span
                style={{
                  fontSize: 'var(--erp-text-caption)',
                  color: allReviewed ? '#16a34a' : '#64748b',
                  fontWeight: 600,
                }}
              >
                {allReviewed
                  ? '✓ All invoices reviewed. Ready to save.'
                  : `${reviewedCount} of ${rows.length} invoices reviewed · Confirm every invoice to finish`}
              </span>
              {error && (
                <span className="completion-error" role="alert">
                  {error}
                </span>
              )}
              {(timeInvalid || odoInvalid) && (
                <span className="completion-error">
                  Check the return time and odometer against departure.
                </span>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              className="erp-button"
              disabled={busy}
              onClick={onClose}
              style={{
                padding: '8px 16px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#475569',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: 'var(--erp-text-button)',
                fontWeight: 600,
              }}
            >
              Cancel
            </button>
            <div className="completion-submit">
              <button
                type="button"
                className="btn btn-primary erp-button erp-button-primary"
                disabled={
                  busy ||
                  (needsHandBack && !handedBack) ||
                  !allReviewed ||
                  timeInvalid ||
                  odoInvalid
                }
                onClick={() =>
                  onSubmit({
                    returnTime:
                      returnTime.length === 16 ? returnTime + ':00' : returnTime,
                    endOdometer: odometer === '' ? null : Number(odometer),
                    notes,
                    rejectedGoodsConfirmed: handedBack,
                    reconciliation: reconciliationPayload(rows, entries),
                  })
                }
                style={{
                  padding: '8px 18px',
                  borderRadius: '6px',
                  backgroundColor: '#0284c7',
                  color: '#ffffff',
                  fontSize: 'var(--erp-text-button)',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: 'none',
                }}
              >
                {busy ? 'Saving…' : 'Submit & Mark Delivered'}
              </button>
            </div>
          </div>
        </footer>
      </section>

    </div>
  );
}
