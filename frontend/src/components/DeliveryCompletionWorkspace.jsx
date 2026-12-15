import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, CircleX, CreditCard, Edit2, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { deliveryApi } from '../api/apiClient';
import { useDataSync } from '../hooks/useDataSync';
import { hasPermission } from '../utils/moduleAccess';
import { invoiceReconciliationSummary, tripReconciliationSummaries } from '../utils/deliveryReconciliation';
import { advanceOriginLabel } from '../utils/invoiceBalanceOrigin';
import { currentBusinessDateTime, normalizeScheduleDateTime } from '../utils/deliverySchedule';
import { normalizeNumericInput } from '../utils/numericInput';
import EmployeeDirectoryToolbar from './EmployeeDirectoryToolbar';
import FilterSelect from './FilterSelect';
import SalesReturnWorkspace from './SalesReturnWorkspace';
import SalesTableEmptyState from './SalesTableEmptyState';
import StatusBadge from './StatusBadge';
import './SalesReturnWorkspace.css';
import './SupplierStatusDialog.css';
import './DeliveryCompletionWorkspace.css';

const money = value => `LKR ${Number(value || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const unwrap = response => response.data?.data ?? response.data;
const errorText = (error, fallback) => error.response?.data?.message || fallback;
const methods = [['CASH', 'Cash'], ['CHEQUE', 'Cheque'], ['BANK_TRANSFER', 'Bank transfer']];
const allMethodLabels = { CASH: 'Cash', CHEQUE: 'Cheque', BANK_TRANSFER: 'Bank transfer', CARD: 'Card', ONLINE: 'Online', CREDIT: 'Credit', BILL_TO_BILL: 'Bill to bill' };
const isDeferred = method => method === 'CREDIT' || method === 'BILL_TO_BILL';
const methodLabel = method => allMethodLabels[method] || method;
const invoiceStatusLabels = { IN_TRANSIT: 'On Delivery', DELIVERED: 'Delivered', NOT_DELIVERED: 'Not Delivered' };
const invoiceStatus = outcome => !outcome || outcome === 'PENDING' ? 'IN_TRANSIT' : outcome;
const outstandingGuidanceText = (minimumToDeliver, previousOutstandingRemaining) => {
  if (previousOutstandingRemaining > 0) {
    return `Collect at least ${money(minimumToDeliver)} (${money(previousOutstandingRemaining)} more needed) to clear previous outstanding before marking Delivered.`;
  }
  if (minimumToDeliver > 0) {
    return `Previous outstanding of ${money(minimumToDeliver)} has already been collected. Ready to mark Delivered.`;
  }
  return 'No previous outstanding due. Ready to mark Delivered.';
};

function priorOutstandingItems(invoice, summary, outstandingInvoices) {
  const allocations = summary?.outstandingAllocations || [];
  if (allocations.length > 0) return allocations;
  if (outstandingInvoices?.length > 0) {
    return outstandingInvoices.map(prior => ({
      invoiceId: prior.invoiceId,
      invoiceNumber: prior.invoiceNumber,
      invoiceDate: prior.invoiceDate,
      balanceAmount: Number(prior.balanceAmount ?? prior.netTotal ?? 0),
      paidNow: 0,
      remaining: Number(prior.balanceAmount ?? prior.netTotal ?? 0),
      status: Number(prior.balanceAmount ?? prior.netTotal ?? 0) <= 0 ? 'PAID' : 'UNPAID',
    }));
  }
  return (invoice.carriedOutstandings || [])
    .filter(entry => Number(entry.currentRemaining ?? entry.amount ?? 0) > 0)
    .map(entry => ({
      invoiceId: entry.sourceInvoiceId ?? entry.id,
      invoiceNumber: entry.sourceInvoiceNumber || entry.documentNumber || 'Invoice',
      invoiceDate: entry.sourceInvoiceDate || entry.documentDate || '',
      balanceAmount: Number(entry.currentRemaining ?? entry.amount ?? 0),
      paidNow: 0,
      remaining: Number(entry.currentRemaining ?? entry.amount ?? 0),
      status: 'PENDING',
    }));
}

function PaymentDialog({ trip, invoice, balance, summary, outstandingInvoices = [], records = [], onSaved, onRemoved, onClose }) {
  const dialog = useRef(null);
  const key = useRef(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState(null);
  const [editingRecord, setEditingRecord] = useState(null);
  const [editing, setEditing] = useState(() => records.length === 0);
  const isViewMode = records.length > 0 && !editing;

  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  useEffect(() => { key.current = null; }, [amount, method, reference]);

  const deferred = isDeferred(method);
  const hasTerms = records.some(row => isDeferred(row.method));
  const needsReference = Boolean(method && method !== 'CASH' && !deferred);
  const amountValidFormat = /^\d{1,13}(?:\.\d{1,2})?$/.test(amount) && Number(amount) > 0;
  const amountInvalid = amount !== '' && !amountValidFormat;
  const handleAmountChange = event => {
    const raw = event.target.value;
    if (raw === '') {
      setAmount('');
      return;
    }
    const normalized = normalizeNumericInput(raw.startsWith('.') ? `0${raw}` : raw);
    if (/^\d{0,13}(?:\.\d{0,2})?$/.test(normalized)) {
      setAmount(normalized);
    }
  };

  const previousOutstanding = Number(summary?.previousOutstanding ?? invoice.previousOutstandingBalance ?? 0);
  const minimumToDeliver = Number(summary?.minimumToDeliver ?? previousOutstanding);
  const previousOutstandingRemaining = Number(summary?.previousOutstandingRemaining ?? previousOutstanding);
  const totalRemaining = Number(summary?.totalRemaining ?? (balance + previousOutstandingRemaining));
  const totalToPay = Number(summary?.totalToPay ?? invoice.totalAmountToPay ?? (balance + previousOutstanding));
  const paidAmount = Number(summary?.collected ?? records.filter(row => !isDeferred(row.method)).reduce((sum, row) => sum + Number(row.amount || 0), 0));
  const displayRecords = isViewMode
    ? Object.values(records.reduce((acc, record) => {
        const existing = acc[record.method];
        if (!existing) {
          acc[record.method] = {
            id: record.method,
            method: record.method,
            amount: Number(record.amount || 0),
            references: record.reference ? [record.reference] : [],
          };
        } else {
          existing.amount = Math.round((existing.amount + Number(record.amount || 0)) * 100) / 100;
          if (record.reference && !existing.references.includes(record.reference)) {
            existing.references.push(record.reference);
          }
        }
        return acc;
      }, {}))
    : records.map(record => ({
        ...record,
        references: record.reference ? [record.reference] : [],
      }));
  const meetsMinimum = previousOutstandingRemaining <= 0
    || (!deferred && Number(amount) >= previousOutstandingRemaining);
  const valid = method && amountValidFormat && meetsMinimum
    && (!needsReference || reference.trim())
    && (!deferred || ((!hasTerms || (editingRecord && isDeferred(editingRecord.method))) && Number(amount) === balance));

  const startEditRecord = record => {
    setError('');
    setEditingRecord(record);
    setMethod(record.method);
    setAmount(Number(record.amount || 0).toFixed(2));
    setReference(record.reference || '');
  };

  const cancelEditRecord = () => {
    setError('');
    setEditingRecord(null);
    setMethod('');
    setAmount('');
    setReference('');
  };

  const remove = async id => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await deliveryApi.removeCollection(trip.id, id);
      onRemoved(id);
      if (editingRecord?.id === id) cancelEditRecord();
      setRemoving(null);
    } catch (error) {
      setError(errorText(error, 'Could not remove the payment. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const save = async event => {
    event.preventDefault();
    if (busy || !valid) return;
    setBusy(true);
    setError('');
    try {
      const existingSameMethod = !editingRecord && !deferred
        ? records.find(row => row.method === method)
        : null;
      const replaceId = editingRecord?.id ?? existingSameMethod?.id ?? null;
      const nextAmount = existingSameMethod
        ? Math.round((Number(existingSameMethod.amount || 0) + Number(amount)) * 100) / 100
        : Number(amount);
      const refs = existingSameMethod
        ? [existingSameMethod.reference, reference.trim()].filter(Boolean)
        : [reference.trim()].filter(Boolean);
      const nextReference = refs.length ? [...new Set(refs)].join(', ').slice(0, 100) : null;

      key.current ||= crypto.randomUUID();
      const response = await deliveryApi.recordCollection(trip.id, invoice.id, {
        amount: nextAmount,
        method,
        reference: nextReference,
        settlePreviousOutstanding: !deferred && (outstandingInvoices.length > 0 || previousOutstanding > 0),
      }, key.current);
      const saved = unwrap(response);
      onSaved(saved);
      if (replaceId) {
        try {
          await deliveryApi.removeCollection(trip.id, replaceId);
          onRemoved(replaceId);
        } catch (removeErr) {
          setError(errorText(removeErr, 'Saved the new payment, but could not remove the previous entry.'));
        }
        if (editingRecord) setEditingRecord(null);
      }
      setAmount('');
      setMethod('');
      setReference('');
    } catch (err) {
      setError(errorText(err, 'Could not save the payment. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const payableInvoices = useMemo(() => {
    const priorMap = new Map((summary?.priorState || []).map(p => [String(p.invoiceId ?? p.invoiceNumber), p]));
    const priors = (outstandingInvoices || [])
      .filter(p => Number(p.balanceAmount ?? p.netTotal ?? 0) > 0)
      .map(p => {
        const stateRow = priorMap.get(String(p.invoiceId ?? p.invoiceNumber));
        return {
          key: String(p.invoiceId ?? p.invoiceNumber),
          invoiceId: p.invoiceId,
          invoiceNumber: p.invoiceNumber,
          invoiceDate: p.invoiceDate,
          due: Number(stateRow?.balanceAmount ?? p.balanceAmount ?? p.netTotal ?? 0),
          isCurrent: false,
        };
      });
    const currentDue = records.length > 0
      ? Number(summary?.due ?? (Number(balance || 0) + paidAmount))
      : Number(balance || 0);
    if (currentDue > 0 || priors.length === 0) {
      priors.push({
        key: String(invoice.id),
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoice.invoiceDate,
        due: currentDue,
        isCurrent: true,
      });
    }
    return priors;
  }, [outstandingInvoices, summary, records.length, paidAmount, invoice.id, invoice.invoiceNumber, invoice.invoiceDate, balance]);

  const buildMethodLinesFromRecords = useCallback((recs) => {
    const fixed = ['CASH', 'CHEQUE', 'BANK_TRANSFER'];
    return fixed.map(m => {
      const matching = (recs || []).filter(r => r.method === m);
      const sum = matching.reduce((acc, r) => acc + Number(r.amount || 0), 0);
      const refs = [...new Set(matching.map(r => r.reference).filter(Boolean))].join(', ');
      return {
        method: m,
        amount: sum > 0 ? sum.toFixed(2) : '',
        reference: refs,
      };
    });
  }, []);

  const [methodLines, setMethodLines] = useState(() => buildMethodLinesFromRecords(records));

  useEffect(() => {
    if (!editing || records.length > 0) {
      setMethodLines(buildMethodLinesFromRecords(records));
    }
  }, [records, editing, buildMethodLinesFromRecords]);

  const updateMethodLine = (methodCode, patch) => {
    setMethodLines(prev => prev.map(line => (line.method === methodCode ? { ...line, ...patch } : line)));
  };

  const handleMethodAmountChange = (methodCode, raw) => {
    if (raw === '') {
      updateMethodLine(methodCode, { amount: '' });
      return;
    }
    const normalized = normalizeNumericInput(raw.startsWith('.') ? `0${raw}` : raw);
    if (/^\d{0,13}(?:\.\d{0,2})?$/.test(normalized)) {
      updateMethodLine(methodCode, { amount: normalized });
    }
  };

  const allEnteredLines = useMemo(
    () => methodLines.filter(line => String(line.amount || '').trim() !== '' || String(line.reference || '').trim() !== ''),
    [methodLines]
  );

  const enteredTotal = useMemo(
    () => allEnteredLines.reduce((sum, l) => sum + (Number(l.amount) > 0 ? Number(l.amount) : 0), 0),
    [allEnteredLines]
  );

  const collectTarget = useMemo(
    () => payableInvoices.reduce((sum, inv) => sum + Number(inv.due || 0), 0),
    [payableInvoices]
  );

  const linesValid = allEnteredLines.length > 0
    && allEnteredLines.every(l =>
      l.method
      && /^\d{1,13}(?:\.\d{1,2})?$/.test(l.amount)
      && Number(l.amount) > 0
      && (l.method === 'CASH' || l.reference.trim())
    )
    && (previousOutstanding <= 0 || enteredTotal >= previousOutstanding);

  const saveMultiInvoice = async event => {
    event.preventDefault();
    if (busy || !linesValid) return;
    setBusy(true);
    setError('');
    try {
      for (const line of methodLines) {
        const amtNum = Number(line.amount || 0);
        const ref = line.reference.trim();
        const existingForMethod = records.filter(row => row.method === line.method);
        if (amtNum > 0) {
          const response = await deliveryApi.recordCollection(trip.id, invoice.id, {
            amount: amtNum,
            method: line.method,
            reference: ref ? ref.slice(0, 100) : null,
            settlePreviousOutstanding: outstandingInvoices.length > 0 || previousOutstanding > 0,
          }, crypto.randomUUID());
          const saved = unwrap(response);
          onSaved(saved);
        }
        for (const oldRec of existingForMethod) {
          try {
            await deliveryApi.removeCollection(trip.id, oldRec.id);
            onRemoved(oldRec.id);
          } catch {
            // ignore cleanup warning
          }
        }
      }
      setEditing(false);
    } catch (err) {
      setError(errorText(err, 'Could not save the payment. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialog} className="trip-entry-dialog trip-payment-dialog" aria-labelledby="trip-payment-dialog-title"
      onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!busy) onClose(); }}>
      <header className="onhold-review-header">
        <div className="trip-dialog-heading">
          <h2 id="trip-payment-dialog-title" className="erp-dialog-title">{isViewMode ? 'View Payment' : records.length ? 'Edit Payment' : 'Add Payment'} · {invoice.invoiceNumber}</h2>
          <p>{[invoice.customerName, invoice.customerAddress].filter(Boolean).join(' · ')}</p>
        </div>
        <button type="button" className="onhold-review-close" aria-label="Close payment" disabled={busy} onClick={onClose}><X size={18}/></button>
      </header>
      <form id="trip-payment-dialog-form" className="trip-payment-dialog-form" onSubmit={editingRecord ? save : saveMultiInvoice}>
        <dl className="trip-payment-dialog-summary" aria-label="Payment amount summary">
          <div className="trip-payment-summary-total"><dt>{isViewMode ? 'Total bill' : 'Remaining to collect'}</dt><dd>{money(collectTarget)}</dd></div>
          {(() => {
            const diff = Math.round((enteredTotal - collectTarget) * 100) / 100;
            const isOverpaid = diff > 0;
            const remainingAfter = Math.max(0, Math.round((collectTarget - enteredTotal) * 100) / 100);
            return (
              <>
                <div><dt>{isViewMode ? 'Total paid' : 'Total paying'}</dt><dd>{money(enteredTotal)}</dd></div>
                <div>
                  <dt>{isOverpaid ? 'Overpaid (Advance)' : 'Remaining balance'}</dt>
                  <dd style={{ color: isOverpaid ? '#0f766e' : remainingAfter === 0 && enteredTotal > 0 ? '#15803d' : undefined }}>
                    {money(isOverpaid ? diff : remainingAfter)}
                  </dd>
                </div>
              </>
            );
          })()}
        </dl>
        <p className={`trip-min-payment-alert${previousOutstandingRemaining > 0 ? ' trip-entry-error' : ' is-clear'}`} role="status">
          {outstandingGuidanceText(minimumToDeliver, previousOutstandingRemaining)}
        </p>

        <fieldset disabled={busy || isViewMode} className="trip-invoice-pay-list">
            <div className="trip-invoice-summary-grid" aria-label="Invoices to settle">
              {(() => {
                let pool = Math.round(enteredTotal * 100) / 100;
                return payableInvoices.map(inv => {
                  const due = Math.round(Number(inv.due || 0) * 100) / 100;
                  let chipStatus = 'UNPAID';
                  let chipLabel = 'Unpaid';
                  if (inv.isCurrent) {
                    const paidCurrent = pool;
                    if (paidCurrent > due && due >= 0 && enteredTotal > 0) {
                      chipStatus = 'PAID_MORE';
                      chipLabel = 'Overpaid';
                    } else if (due <= 0 || paidCurrent >= due) {
                      chipStatus = 'PAID';
                      chipLabel = 'Paid';
                    } else if (paidCurrent > 0) {
                      chipStatus = 'PARTIAL';
                      chipLabel = 'Partial Paid';
                    }
                  } else {
                    const take = Math.min(pool, due);
                    pool = Math.max(0, Math.round((pool - take) * 100) / 100);
                    if (due <= 0 || take >= due) {
                      chipStatus = 'PAID';
                      chipLabel = 'Paid';
                    } else if (take > 0) {
                      chipStatus = 'PARTIAL';
                      chipLabel = 'Partial Paid';
                    }
                  }
                  return (
                    <div key={inv.key} className={`trip-invoice-summary-chip${inv.isCurrent ? ' is-current' : ' is-outstanding'}`}>
                      <div className="trip-invoice-chip-top">
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                          <strong>{inv.invoiceNumber}</strong>
                          <StatusBadge status={chipStatus} label={chipLabel} />
                        </div>
                        <span className={`trip-invoice-chip-tag${inv.isCurrent ? ' is-current' : ' is-outstanding'}`}>
                          {inv.isCurrent ? 'Current Invoice' : 'Previous Outstanding'}
                        </span>
                      </div>
                      <div className="trip-invoice-chip-bottom">
                        <span>{inv.isCurrent ? 'Current delivery' : (inv.invoiceDate || 'Previous')}</span>
                        <strong>{money(inv.due)}</strong>
                      </div>
                    </div>
                  );
                });
              })()}
            </div>
            <div className="trip-invoice-pay-row trip-invoice-pay-row-single">
              <div className="trip-invoice-pay-lines">
                {methodLines.map(line => {
                  const lineNeedsRef = Boolean(line.method && line.method !== 'CASH');
                  const lineAmtInvalid = line.amount !== '' && !(/^\d{1,13}(?:\.\d{1,2})?$/.test(line.amount) && Number(line.amount) > 0);
                  return (
                    <div key={line.method} className="trip-invoice-pay-line">
                      <span className="trip-invoice-pay-method-label">{methodLabel(line.method)}</span>
                      <input
                        className="erp-field trip-invoice-pay-amount"
                        inputMode="decimal"
                        placeholder="0.00"
                        aria-label={`${methodLabel(line.method)} amount`}
                        aria-invalid={lineAmtInvalid || undefined}
                        value={line.amount}
                        onChange={event => handleMethodAmountChange(line.method, event.target.value)}
                      />
                      {lineNeedsRef && (
                        <input
                          className="erp-field trip-invoice-pay-ref"
                          maxLength={100}
                          placeholder="Reference *"
                          aria-label={`${methodLabel(line.method)} reference`}
                          value={line.reference}
                          onChange={event => updateMethodLine(line.method, { reference: event.target.value })}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </fieldset>
        {error && <p className="trip-entry-error" role="alert">{error}</p>}
      </form>
      <footer className="trip-entry-dialog-footer">
        <button className="btn btn-glass erp-button" type="button" disabled={busy} onClick={onClose}>Close</button>
        {!isViewMode && (
          <button
            className="btn btn-primary erp-button erp-button-primary trip-record-payment"
            type="submit"
            form="trip-payment-dialog-form"
            disabled={busy || !linesValid}
          >
            {busy ? 'Saving…' : records.length > 0 ? 'Update Payment' : 'Add Payment'}
          </button>
        )}
        {isViewMode && (
          <button type="button" className="btn btn-primary erp-button erp-button-primary" disabled={busy} onClick={() => setEditing(true)}>
            <Edit2 size={15}/>Edit Payment
          </button>
        )}
      </footer>
      {removing && (
        <ConfirmRemovePaymentDialog
          record={removing}
          invoice={invoice}
          busy={busy}
          error={error}
          onClose={() => { if (!busy) setRemoving(null); }}
          onConfirm={() => remove(removing.id)}
        />
      )}
    </dialog>
  );
}

function ConfirmRemovePaymentDialog({ record, invoice, busy, error, onConfirm, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog ref={dialog} className="glass-modal supplier-status-dialog supplier-status-deactivate trip-confirm-remove-payment-dialog"
      aria-labelledby="trip-confirm-remove-payment-title" aria-describedby="trip-confirm-remove-payment-description"
      onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!busy) onClose(); }}>
      <header>
        <div className="purchasing-status-symbol"><Trash2 size={19} aria-hidden="true"/></div>
        <h3 id="trip-confirm-remove-payment-title">Remove Payment?</h3>
        <button type="button" className="onhold-review-close" aria-label="Close remove payment confirmation"
          disabled={busy} onClick={onClose}><X size={18}/></button>
      </header>
      <div className="purchasing-status-body">
        <strong>{methodLabel(record.method)} · {money(record.amount)}</strong>
        <p id="trip-confirm-remove-payment-description" className="purchasing-status-description">
          Are you sure you want to remove this payment entry from {invoice.invoiceNumber}?
        </p>
        {error && <p className="trip-entry-error" role="alert">{error}</p>}
      </div>
      <footer>
        <button className="btn btn-glass erp-button" type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="supplier-status-confirm" type="button" autoFocus disabled={busy} onClick={onConfirm}>
          {busy ? 'Removing…' : 'Remove Payment'}
        </button>
      </footer>
    </dialog>
  );
}

function InvoiceSettlementTable({ invoice, balance, summary, priorItems = [] }) {
  const appliedReturnCredit = Number(summary?.appliedReturnCredit || 0);
  const paidMoreAmount = Number(summary?.paidMoreAmount ?? summary?.advance ?? 0);
  const currentPaidNow = Number(summary?.collectedForInvoice || 0);
  const advanceUsed = Number(summary?.advanceUsed || 0);
  const invoiceAdvance = Number(invoice.previousAdvanceBalance ?? invoice.customerAdvanceBalance ?? advanceUsed);
  const netPayable = Math.max(0, Number(summary?.due ?? balance) - invoiceAdvance - appliedReturnCredit);
  return (
    <div className="erp-table-frame trip-outstanding-table-frame">
      <table className="erp-table trip-outstanding-table" aria-label="Outstanding invoices breakdown">
        <thead>
          <tr>
            <th>Invoice #</th>
            <th>Date</th>
            <th className="erp-table-number">Total</th>
            <th className="erp-table-number">Total Amount to Pay</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {priorItems.map(prior => (
            <tr key={prior.invoiceId}>
              <td><strong>{prior.invoiceNumber}</strong><small>Previous invoice</small></td>
              <td>{prior.invoiceDate || '—'}</td>
              <td className="erp-table-number">{money(prior.balanceAmount)}</td>
              <td className="erp-table-number"><strong style={{ fontWeight: 700, color: '#0f172a' }}>{money(prior.balanceAmount)}</strong></td>
              <td><StatusBadge status={prior.status === 'PAID' ? 'PAID' : prior.status === 'PARTIAL' ? 'PARTIAL' : 'UNPAID'} label={prior.status === 'PAID' ? 'Paid' : prior.status === 'PARTIAL' ? 'Partial Paid' : 'Unpaid'} /></td>
            </tr>
          ))}
          <tr className="trip-outstanding-current-row">
            <td><strong>{invoice.invoiceNumber}</strong><small>Current delivery</small></td>
            <td>{invoice.invoiceDate || '—'}</td>
            <td className="erp-table-number">{money(invoice.netTotal ?? summary?.due ?? balance)}</td>
            <td className="erp-table-number">
              <strong style={{ fontWeight: 700, color: '#0f172a' }}>{money(netPayable)}</strong>
              {invoiceAdvance > 0 && <small style={{ display: 'block', color: '#15803d', fontWeight: 500 }}>− Adv: {money(invoiceAdvance)}</small>}
              {appliedReturnCredit > 0 && <small style={{ display: 'block', color: '#c2410c', fontWeight: 500 }}>− Return: {money(appliedReturnCredit)}</small>}
            </td>
            <td><StatusBadge status={paidMoreAmount > 0 ? 'PAID_MORE' : balance <= 0 ? 'PAID' : (currentPaidNow > 0 || advanceUsed > 0) ? 'PARTIAL' : 'UNPAID'} label={paidMoreAmount > 0 ? 'Overpaid' : balance <= 0 ? 'Paid' : (currentPaidNow > 0 || advanceUsed > 0) ? 'Partial Paid' : 'Unpaid'} /></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function InvoiceDeliveryDialog({ trip, invoice, balance, summary, outstandingInvoices = [], records, customerReturns, customerReturnDraft = null, outcome, settlementIncomplete,
  canReview, canPay, canReturn, canReopen, outcomeBusy, outcomeError, onOutcome, onConfirmDelivered, onOpenPayment, onOpenReturn, onClose }) {
  const dialog = useRef(null);
  const unlocked = outcome === 'PENDING';
  const disabled = outcomeBusy;

  const previousOutstanding = Number(summary?.previousOutstanding ?? invoice.previousOutstandingBalance ?? 0);
  const appliedReturnCredit = Number(summary?.appliedReturnCredit || 0);
  const paidMoreAmount = Number(summary?.paidMoreAmount ?? summary?.advance ?? 0);
  const totalToPay = Number(summary?.totalToPay ?? invoice.totalAmountToPay ?? balance);
  const previousOutstandingRemaining = Number(summary?.previousOutstandingRemaining ?? previousOutstanding);
  const minimumToDeliver = Number(summary?.minimumToDeliver ?? previousOutstanding);
  const outstandingAllocations = priorOutstandingItems(invoice, summary, outstandingInvoices);
  const currentPaidNow = Number(summary?.collectedForInvoice || 0);
  const paidAmount = Number(summary?.collected ?? records.filter(row => !isDeferred(row.method)).reduce((sum, row) => sum + Number(row.amount || 0), 0));
  const returnProductCount = customerReturnDraft?.lines?.length || 0;
  const priorShortfall = previousOutstandingRemaining > 0;

  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog ref={dialog} className="trip-entry-dialog trip-invoice-dialog" aria-labelledby="trip-invoice-dialog-title" onCancel={event => {
      event.preventDefault();
      event.stopPropagation();
      if (!disabled) onClose();
    }}>
      <header className="onhold-review-header">
        <div className="trip-dialog-heading">
          <h2 id="trip-invoice-dialog-title" className="erp-dialog-title">Invoice {invoice.invoiceNumber}</h2>
          <p>{[invoice.customerName, invoice.customerAddress].filter(Boolean).join(' · ')}</p>
        </div>
        <button type="button" className="onhold-review-close" aria-label="Close invoice" disabled={disabled} onClick={onClose}><X size={18}/></button>
      </header>
      <div className="trip-invoice-dialog-body">
        <dl className="trip-payment-balance" aria-label="Invoice amounts">
          <div>
            <dt>Invoice number</dt>
            <dd>{invoice.invoiceNumber}</dd>
          </div>
          <div>
            <dt>Total bill amount</dt>
            <dd>{money(totalToPay)}</dd>
          </div>
          <div>
            <dt>Paid</dt>
            <dd>{money(paidAmount)}</dd>
          </div>
          <div>
            <dt>Sales return products</dt>
            <dd>{returnProductCount}</dd>
          </div>
        </dl>
        <p className={`trip-min-payment-alert${priorShortfall ? ' trip-entry-error' : ' is-clear'}`} role="status">
          {outstandingGuidanceText(minimumToDeliver, previousOutstandingRemaining)}
        </p>
        <section className="trip-outstanding-breakdown" aria-label="Previous outstanding settlement">
          <div className="trip-outstanding-header">
            <h3>{outstandingAllocations.length > 0 ? 'Outstanding Settlement Plan (Oldest First)' : 'Invoice Settlement'}</h3>
            {outstandingAllocations.length > 0 && summary?.settledPriorTotal > 0 && previousOutstandingRemaining === 0 && (
              <span className="trip-outstanding-settled-pill">Previous outstanding settled</span>
            )}
          </div>
          <InvoiceSettlementTable invoice={invoice} balance={balance} summary={summary} priorItems={outstandingAllocations} />
        </section>
        <section aria-label="Invoice delivery entries" className="trip-invoice-entries">
          {unlocked && <div className="trip-invoice-buttons">
            {canPay && <button type="button" className="btn btn-primary erp-button erp-button-primary"
              disabled={disabled} aria-haspopup="dialog" onClick={onOpenPayment}><CreditCard size={15}/>{records.length ? 'View Payment' : 'Add Payment'}</button>}
            {canReturn && <button type="button" className="btn erp-button trip-sales-return-button"
              disabled={disabled} aria-haspopup="dialog" onClick={onOpenReturn}><RotateCcw size={15}/>{customerReturnDraft?.lines?.length ? 'View Sales Return' : 'Add Sales Return'}</button>}
          </div>}
          {outcomeError && <p className="trip-entry-error" role="alert">{outcomeError}</p>}
          {customerReturns.length > 0 && <div>
            <h3>Trip returns for this customer</h3>
            <ul className="trip-records">{customerReturns.map(row => (
              <li key={row.id}><span>{row.returnNumber}<small>Recorded on delivery</small></span><strong>{money(row.amount)}</strong></li>
            ))}</ul>
          </div>}
          {outcome === 'DELIVERED' && <p className="trip-arrival-guidance">Delivered invoices are locked for payments and sales returns.</p>}
          {outcome === 'NOT_DELIVERED' && <p className="trip-arrival-guidance">{trip.invoiceIds?.includes(invoice.id)
            ? 'This invoice will return to Pending Delivery when the trip closes.'
            : 'This invoice was returned to Pending Delivery.'}</p>}
        </section>
      </div>
      <footer className="trip-entry-dialog-footer">
        <button className="btn btn-glass erp-button" type="button" disabled={disabled} onClick={onClose}>Close</button>
        {canReview && unlocked && (
          <button type="button" className="btn btn-primary erp-button erp-button-primary trip-delivered-button"
            disabled={disabled || settlementIncomplete || priorShortfall} onClick={onConfirmDelivered}>Mark Delivered</button>
        )}
        {canReopen && outcome === 'DELIVERED' && (
          <button className="btn btn-primary erp-button erp-button-primary trip-edit-delivery-button" type="button" disabled={disabled}
            onClick={() => onOutcome('PENDING')}><Edit2 size={15}/>Edit Delivery</button>
        )}
      </footer>
    </dialog>
  );
}

function ConfirmDeliveredDialog({ invoice, busy, error, onConfirm, onClose }) {
  const dialog = useRef(null);
  const [remark, setRemark] = useState('');
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog ref={dialog} className="glass-modal supplier-status-dialog supplier-status-activate trip-confirm-delivered-dialog"
      aria-labelledby="trip-confirm-delivered-title" aria-describedby="trip-confirm-delivered-description"
      onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!busy) onClose(); }}>
      <header>
        <div className="purchasing-status-symbol"><CheckCircle2 size={19} aria-hidden="true"/></div>
        <h3 id="trip-confirm-delivered-title">Mark as Delivered?</h3>
        <button type="button" className="onhold-review-close" aria-label="Close delivered confirmation"
          disabled={busy} onClick={onClose}><X size={18}/></button>
      </header>
      <div className="purchasing-status-body">
        <strong>{invoice.invoiceNumber} · {invoice.customerName}</strong>
        <p id="trip-confirm-delivered-description" className="purchasing-status-description">
          Are you sure you want to mark this invoice as Delivered? Delivered invoices are locked for payments and sales returns.
        </p>
        <label className="purchasing-status-reason">
          <span>Remarks (Optional)</span>
          <textarea className="erp-field" value={remark} maxLength={1000} disabled={busy}
            aria-label="Delivery remarks"
            placeholder="Optional delivery remarks..."
            onChange={event => setRemark(event.target.value)} />
        </label>
        {error && <p className="trip-entry-error" role="alert">{error}</p>}
      </div>
      <footer>
        <button className="btn btn-glass erp-button" type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="btn btn-primary erp-button erp-button-primary trip-delivered-button" type="button" autoFocus disabled={busy} onClick={() => onConfirm(remark.trim())}>
          {busy ? 'Saving…' : 'Confirm Delivered'}
        </button>
      </footer>
    </dialog>
  );
}

function DeliveryOutcomeChoiceDialog({ invoice, balance, summary, outstandingInvoices = [], onDelivered, onNotDelivered, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  const priorItems = priorOutstandingItems(invoice, summary, outstandingInvoices);

  return (
    <dialog ref={dialog} className="glass-modal supplier-status-dialog supplier-status-activate trip-entry-dialog trip-choice-dialog" aria-labelledby="trip-outcome-choice-title"
      onCancel={event => { event.preventDefault(); event.stopPropagation(); onClose(); }}>
      <header>
        <div className="purchasing-status-symbol"><CheckCircle2 size={19} aria-hidden="true"/></div>
        <h3 id="trip-outcome-choice-title">Delivery Status · {invoice.invoiceNumber}</h3>
        <button type="button" className="onhold-review-close" aria-label="Close delivery status choice" onClick={onClose}><X size={18}/></button>
      </header>
      <div className="purchasing-status-body">
        <strong>{[invoice.customerName, invoice.customerAddress].filter(Boolean).join(' · ')}</strong>
        <InvoiceSettlementTable invoice={invoice} balance={balance} summary={summary} priorItems={priorItems} />
        <p className="purchasing-status-description">Was this invoice delivered to the customer? Choose an option to continue.</p>
      </div>
      <footer>
        <button className="btn btn-glass erp-button" type="button" onClick={onClose}>Cancel</button>
        <button className="btn erp-button trip-sales-return-button" type="button" onClick={onNotDelivered}>Not Delivered</button>
        <button className="btn erp-button trip-delivered-button" type="button" autoFocus onClick={onDelivered}>Delivered</button>
      </footer>
    </dialog>
  );
}

function NotDeliveredDialog({ invoice, hasEntries, busy, error, onReviewPayments, onConfirm, onClose }) {
  const dialog = useRef(null);
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  const trimmedReason = reason.trim();
  const reasonError = !trimmedReason
    ? 'Enter a reason for not delivering.'
    : trimmedReason.length > 1000
      ? 'The reason must be 1,000 characters or fewer.'
      : '';

  return (
    <dialog ref={dialog} className="glass-modal supplier-status-dialog supplier-status-deactivate trip-not-delivered-dialog" aria-labelledby="trip-not-delivered-title"
      aria-describedby="trip-not-delivered-description"
      onCancel={event => { event.preventDefault(); event.stopPropagation(); if (!busy) onClose(); }}>
      <header>
        <div className="purchasing-status-symbol"><CircleX size={19} aria-hidden="true"/></div>
        <h3 id="trip-not-delivered-title">Mark Not Delivered?</h3>
        <button type="button" className="onhold-review-close" aria-label="Close delivery confirmation"
          disabled={busy} onClick={onClose}><X size={18}/></button>
      </header>
      <div className="purchasing-status-body">
        <strong>{invoice.invoiceNumber} · {invoice.customerName}</strong>
        <p id="trip-not-delivered-description" className="purchasing-status-description">{hasEntries
          ? 'All recorded payments and payment terms for this invoice will be removed when marked as Not Delivered. The invoice will return to Pending Delivery.'
          : 'The invoice will return to Pending Delivery and can be scheduled on another trip.'}</p>
        <label className="purchasing-status-reason">
          <span>Reason for not delivering <span className="purchasing-status-required">*</span></span>
          <textarea className="erp-field" value={reason} maxLength={1000} disabled={busy} required
            aria-label="Reason for not delivering" aria-invalid={Boolean(touched && reasonError)}
            placeholder="Explain why this invoice was not delivered..."
            onChange={event => { setTouched(true); setReason(event.target.value); }} />
          {touched && reasonError && <small className="purchasing-status-error">{reasonError}</small>}
        </label>
        {error && <p className="trip-entry-error" role="alert">{error}</p>}
      </div>
      <footer>
        <button className="btn btn-glass erp-button" type="button" autoFocus disabled={busy} onClick={onClose}>Back</button>
        <button className="supplier-status-confirm" type="button" disabled={busy || Boolean(reasonError)}
          onClick={() => {
            setTouched(true);
            if (reasonError) return;
            onConfirm(trimmedReason);
          }}>
          {busy ? 'Saving…' : 'Return to Pending'}
        </button>
      </footer>
    </dialog>
  );
}

function ReturnDialog({ trip, invoice, initialDraft = null, onSaved, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);
  return (
    <dialog ref={dialog} className="trip-entry-dialog trip-return-dialog" aria-label="Add sales return" onCancel={event => { event.preventDefault(); event.stopPropagation(); }}>
      <SalesReturnWorkspace
        initialDeliveryId={trip.id}
        initialTripInvoiceId={invoice.id}
        initialCustomerId={invoice.customerId}
        deliveryCustomerName={invoice.customerName}
        initialDraft={initialDraft}
        portalTarget={dialog}
        onSaved={onSaved}
        onClose={onClose}
      />
    </dialog>
  );
}

function ArrivalDialog({ trip, canComplete, needsHandBack, busy, error, onSave, onClose }) {
  const dialog = useRef(null);
  const [arrival, setArrival] = useState(
    () => normalizeScheduleDateTime(trip.reportedArrivalTime)
      || normalizeScheduleDateTime(trip.plannedArrival)
      || currentBusinessDateTime(),
  );
  const [remarks, setRemarks] = useState(trip.arrivalRemarks || '');
  const [handedBack, setHandedBack] = useState(false);
  const departure = normalizeScheduleDateTime(trip.departureTime);
  const invalidArrival = !arrival || (departure && arrival < departure);
  const disabled = busy || invalidArrival || (canComplete && needsHandBack && !handedBack);

  useEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog ref={dialog} className="trip-entry-dialog" aria-labelledby="trip-arrival-title" onCancel={event => {
      event.preventDefault();
      if (!busy) onClose();
    }}>
      <header className="onhold-review-header">
        <div className="onhold-review-heading">
          <span className="onhold-review-symbol"><CheckCircle2 size={20}/></span>
          <div><h2 id="trip-arrival-title" className="erp-dialog-title">Complete Delivery</h2><p>{trip.deliveryNumber}</p></div>
        </div>
        <button type="button" className="onhold-review-close" aria-label="Close arrival details" disabled={busy} onClick={onClose}><X size={18}/></button>
      </header>
      <form className="trip-payment-form" onSubmit={event => {
        event.preventDefault();
        if (!disabled) onSave({
          arrivalTime: arrival.length === 16 ? arrival + ':00' : arrival,
          remarks,
          handedBack,
        });
      }}>
        <fieldset className="trip-payment-fields" disabled={busy}>
          <label>Actual arrival date &amp; time *
            <input className="erp-field" type="datetime-local" min={departure || undefined} value={arrival}
              aria-label="Actual arrival date and time" required onChange={event => setArrival(event.target.value)} />
          </label>
          <label>Remarks
            <textarea className="erp-field trip-arrival-remarks" value={remarks} maxLength={1000}
              placeholder="Trip notes or delivery remarks" onChange={event => setRemarks(event.target.value)} />
          </label>
        </fieldset>
        {!canComplete && <p className="trip-arrival-guidance">Save the arrival for office review.</p>}
        {canComplete && needsHandBack && <label className="trip-hand-back"><input type="checkbox" checked={handedBack}
          disabled={busy} onChange={event => setHandedBack(event.target.checked)} /> Rejected goods were handed back to customers</label>}
        {(error || invalidArrival) && <p className="trip-entry-error" role="alert">{error || 'Enter an arrival date and time at or after departure.'}</p>}
        <div className="trip-payment-actions">
          <button className="btn btn-glass erp-button" type="button" disabled={busy} onClick={onClose}>Back</button>
          <button className="btn btn-primary erp-button erp-button-primary" type="submit" disabled={disabled}>
            {busy ? 'Saving…' : canComplete ? 'Submit & Mark Delivered' : 'Save Arrival'}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export default function DeliveryCompletionWorkspace({ preview, user, busy, error, onViewInvoice, onClose, onSubmit }) {
  const [live, setLive] = useState(preview);
  const heading = useRef(null);
  const refreshSequence = useRef(0);
  const [refreshError, setRefreshError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [dialog, setDialog] = useState(null);
  const [arrivalSaving, setArrivalSaving] = useState(false);
  const [arrivalError, setArrivalError] = useState('');
  const [savingOutcome, setSavingOutcome] = useState(null);
  const [outcomeError, setOutcomeError] = useState(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  useEffect(() => { heading.current?.focus(); }, []);

  const { trip, invoices = [], collections = [], returnDrafts = [], recordedReturns = [], outcomes = [] } = live;
  const canComplete = hasPermission(user, 'DELIVERY_MANAGE');
  const allowedToRecord = live.canRecord ?? canComplete;
  const canPay = allowedToRecord && hasPermission(user, 'PAYMENT_CREATE');
  const canReturn = allowedToRecord && hasPermission(user, 'SALES_RETURN');

  const refresh = async () => {
    const request = ++refreshSequence.current;
    setRefreshing(true);
    try {
      const updated = unwrap(await deliveryApi.getReconciliation(trip.id));
      if (request === refreshSequence.current) {
        setLive(previous => {
          const prevOutcomes = new Map((previous.outcomes || []).map(row => [row.invoiceId, row]));
          const mergedOutcomes = (updated.outcomes || []).map(row => {
            const prev = prevOutcomes.get(row.invoiceId);
            if (!row.reason && prev?.reason && prev.outcome === row.outcome) {
              return { ...row, reason: prev.reason };
            }
            return row;
          });
          return { ...updated, outcomes: mergedOutcomes };
        });
        setRefreshError('');
      }
    } catch (error) {
      if (request === refreshSequence.current) setRefreshError(errorText(error, 'Could not refresh trip activity.'));
    } finally {
      if (request === refreshSequence.current) setRefreshing(false);
    }
  };
  useDataSync(refresh, ['erp:delivery_updated', 'erp:sales_updated'], [trip.id], ['delivery', 'sales', 'returns']);

  const collectionsByInvoice = Object.groupBy(collections, row => row.invoiceId);
  const outcomeByInvoice = new Map(outcomes.map(row => [row.invoiceId, row]));
  const payments = collections.filter(row => !isDeferred(row.method));
  const paymentsByInvoice = Object.groupBy(payments, row => row.invoiceId);
  const keptInvoices = invoices.filter(({ invoice }) => outcomeByInvoice.get(invoice.id)?.outcome !== 'NOT_DELIVERED');
  const summaries = tripReconciliationSummaries(keptInvoices,
    Object.fromEntries(keptInvoices.map(({ invoice }) => [invoice.id, { payments: paymentsByInvoice[invoice.id] || [] }])));
  const termsFor = invoiceId => collectionsByInvoice[invoiceId]?.find(row => isDeferred(row.method));
  const needsTerms = invoiceId => {
    const terms = termsFor(invoiceId);
    return Boolean(terms) && Math.round(Number(terms.amount || 0) * 100) !== Math.round((summaries[invoiceId]?.outstanding || 0) * 100);
  };
  const undecided = invoices.filter(({ invoice }) => !outcomeByInvoice.has(invoice.id) || outcomeByInvoice.get(invoice.id).outcome === 'PENDING').length;
  const missingTerms = keptInvoices.filter(({ invoice }) => outcomeByInvoice.get(invoice.id)?.outcome === 'DELIVERED' && needsTerms(invoice.id)).length;
  const totalAmountToPay = invoices.reduce((total, row) => {
    const { invoice } = row;
    const summary = summaries[invoice.id] || invoiceReconciliationSummary(row);
    const prevOutstanding = Number(summary.previousOutstanding || 0);
    const prevAdvance = Number(invoice.previousAdvanceBalance ?? invoice.customerAdvanceBalance ?? 0);
    return total + Math.max(0, Number(invoice.netTotal || 0) - Number(summary.returned || 0) + prevOutstanding - prevAdvance);
  }, 0);
  const collected = payments.reduce((total, row) => total + Number(row.amount), 0);
  const cash = payments.filter(row => row.method === 'CASH').reduce((total, row) => total + Number(row.amount), 0);
  const selectedRow = invoices.find(row => row.invoice.id === dialog?.invoiceId);
  const selected = selectedRow?.invoice;
  const selectedOutcome = outcomeByInvoice.get(selected?.id)?.outcome || 'PENDING';
  const term = query.trim().toLowerCase();
  const visible = invoices.filter(({ invoice }) => (
    (statusFilter === 'ALL' || invoiceStatus(outcomeByInvoice.get(invoice.id)?.outcome) === statusFilter)
    && [invoice.invoiceNumber, invoice.customerName].some(value => value?.toLowerCase().includes(term))
  ));
  const rejected = trip.rejectedReturns || [];

  const onCollectionChange = (added, removedId) => {
    setLive(previous => {
      const remaining = (previous.collections || []).filter(row => row.id !== (added?.id ?? removedId));
      return { ...previous, collections: added ? [...remaining, added] : remaining };
    });
    void refresh();
  };

  const onReturnDraftSaved = draft => {
    if (draft?.customerId) {
      setLive(previous => {
        const remaining = (previous.returnDrafts || []).filter(row => row.customerId !== draft.customerId);
        return { ...previous, returnDrafts: [...remaining, draft] };
      });
    }
    window.dispatchEvent(new window.Event('erp:sales_updated'));
    void refresh();
  };

  const openDeliveryReview = invoiceId => {
    const outcome = outcomeByInvoice.get(invoiceId)?.outcome || 'PENDING';
    setOutcomeError(null);
    setDialog({ type: outcome === 'PENDING' && allowedToRecord ? 'choice' : 'invoice', invoiceId });
  };

  const backFromNotDelivered = () => {
    setOutcomeError(null);
    setDialog(previous => ({ ...previous, type: previous?.from === 'choice' ? 'choice' : 'invoice' }));
  };

  const changeInvoiceStep = type => {
    setOutcomeError(null);
    setDialog(previous => previous && { ...previous, type });
  };

  const saveOutcome = async (invoiceId, outcome, reason) => {
    if (savingOutcome !== null) return;
    setSavingOutcome(invoiceId);
    setOutcomeError(null);
    try {
      const updated = unwrap(await deliveryApi.recordOutcome(trip.id, invoiceId, {
        outcome,
        expectedVersion: outcomeByInvoice.get(invoiceId)?.version ?? null,
        reason: reason || undefined,
      }));
      const outcomeRow = { ...updated, reason: updated?.reason ?? (reason || null) };
      setLive(previous => ({
        ...previous,
        collections: outcome === 'NOT_DELIVERED'
          ? (previous.collections || []).filter(row => row.invoiceId !== invoiceId)
          : previous.collections,
        outcomes: [
          ...(previous.outcomes || []).filter(row => row.invoiceId !== invoiceId), outcomeRow,
        ],
      }));
      if (outcome === 'NOT_DELIVERED') {
        window.dispatchEvent(new window.Event('erp:sales_updated'));
        window.dispatchEvent(new window.Event('erp:delivery_updated'));
      }
      void refresh();
      return true;
    } catch (error) {
      setOutcomeError({ invoiceId, message: errorText(error, 'Could not save the invoice outcome.') });
      return false;
    } finally {
      setSavingOutcome(null);
    }
  };

  const saveArrival = async ({ arrivalTime, remarks, handedBack }) => {
    const snapshot = dialog.snapshot;
    if (canComplete) {
      await onSubmit({
        returnTime: arrivalTime,
        notes: remarks,
        rejectedGoodsConfirmed: handedBack,
        expectedTripVersion: snapshot.trip.recordVersion,
        reviewedCollectionIds: (snapshot.collections || []).map(row => row.id),
        reviewedReturnVersions: Object.fromEntries((snapshot.recordedReturns || []).map(row => [row.id, row.version])),
        reviewedOutcomeVersions: Object.fromEntries((snapshot.outcomes || []).map(row => [row.invoiceId, row.version])),
        reconciliation: snapshot.invoices.map(({ invoice }) => ({
          invoiceId: invoice.id, expectedVersion: invoice.recordVersion, payments: [], returns: [], returnReason: '',
        })),
      });
      return;
    }
    setArrivalSaving(true);
    setArrivalError('');
    try {
      const saved = unwrap(await deliveryApi.recordArrival(trip.id, {
        arrivalTime,
        remarks,
        expectedVersion: snapshot.trip.recordVersion,
      }));
      setLive(previous => ({ ...previous, trip: {
        ...previous.trip,
        recordVersion: saved.recordVersion,
        reportedArrivalTime: saved.reportedArrivalTime,
        arrivalRemarks: saved.arrivalRemarks,
      } }));
      setDialog(null);
      void refresh();
    } catch (error) {
      setArrivalError(errorText(error, 'Could not save the arrival. Try again.'));
    } finally {
      setArrivalSaving(false);
    }
  };

  return (
    <section className="grn-page grn-form delivery-workflow-page delivery-completion" aria-labelledby="delivery-completion-title"
      onKeyDown={event => { if (event.key === 'Escape' && !dialog && !busy && !event.defaultPrevented) onClose(); }}>
      <header className="onhold-review-header">
        <div className="onhold-review-heading">
          <span className="onhold-review-symbol"><CheckCircle2 size={20}/></span>
          <div>
            <h1 id="delivery-completion-title" ref={heading} tabIndex={-1} className="erp-dialog-title">{canComplete ? 'Complete Delivery' : 'Trip Activity'} · {trip.deliveryNumber}</h1>
            <p>{[trip.routeName, trip.vehicleNumber].filter(Boolean).join(' · ') || 'On Delivery'}</p>
          </div>
        </div>
        <button className="onhold-review-close" type="button" aria-label={canComplete ? 'Back to Complete Delivery list' : 'Back to Trip Activity list'} disabled={busy} onClick={onClose}><X size={18}/></button>
      </header>

      <div className="trip-activity-body">
        <section className="trip-invoice-panel" aria-label="Trip invoices">
          <EmployeeDirectoryToolbar className="trip-invoice-toolbar" ariaLabel="Search trip invoices"
            placeholder="Search invoices or customers..." value={query}
            onChange={event => setQuery(event.target.value)} onClear={() => setQuery('')}
            searchSibling={<FilterSelect searchable={false} aria-label="Invoice status filter" value={statusFilter}
              onChange={event => setStatusFilter(event.target.value)}>
              <option value="ALL">All Statuses</option>
              {Object.entries(invoiceStatusLabels).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
            </FilterSelect>} />
          {refreshError && <div className="trip-refresh-error">
            <p className="trip-entry-error" role="alert">{refreshError}</p>
            <button className="btn btn-glass erp-button" type="button" disabled={refreshing || busy} onClick={refresh}>Retry</button>
          </div>}
          <div className="trip-invoice-results erp-table-frame erp-table-scroll">
            <table className="erp-table trip-invoice-table" aria-label="Delivery invoices">
              <thead><tr>
                <th scope="col" className="trip-invoice-column">Invoice number</th>
                <th scope="col" className="trip-invoice-customer-column">Customer</th>
                <th scope="col" className="trip-invoice-amount">Invoice total</th>
                <th scope="col" className="trip-invoice-amount trip-invoice-payable-column">Total bill to pay</th>
                <th scope="col" className="trip-invoice-status-column">Status</th>
                <th scope="col" className="trip-invoice-remarks-column">Remarks</th>
              </tr></thead>
              <tbody>
                {visible.map(row => {
                  const { invoice } = row;
                  const decision = outcomeByInvoice.get(invoice.id);
                  const outcome = decision?.outcome || 'PENDING';
                  const status = invoiceStatus(outcome);
                  const summary = summaries[invoice.id] || invoiceReconciliationSummary(row);
                  const prevOutstanding = Number(summary.previousOutstanding || 0);
                  const prevAdvance = Number(invoice.previousAdvanceBalance ?? invoice.customerAdvanceBalance ?? 0);
                  const displayTotalToPay = Math.max(0, Number(invoice.netTotal || 0) - Number(summary.returned || 0) + prevOutstanding - prevAdvance);
                  const terms = termsFor(invoice.id);
                  const outcomeNote = outcome === 'NOT_DELIVERED'
                    ? (trip.invoiceIds?.includes(invoice.id) ? 'Pending on trip close' : 'Returned to Pending')
                    : outcome === 'DELIVERED' && needsTerms(invoice.id) ? 'Payment terms need review.' : '';
                  return (
                    <tr className="trip-invoice-row" key={invoice.id} onClick={event => {
                      if (!busy && !event.target.closest('button')) openDeliveryReview(invoice.id);
                    }}>
                      <td><button className="erp-table-code trip-invoice-number" type="button" disabled={busy}
                        aria-label={`Open invoice ${invoice.invoiceNumber} for ${invoice.customerName}`}
                        aria-haspopup="dialog" onClick={() => onViewInvoice(invoice)}>{invoice.invoiceNumber}</button></td>
                      <td><button className="trip-invoice-name" type="button" disabled={busy}
                        aria-label={`Open delivery details for ${invoice.customerName}, invoice ${invoice.invoiceNumber}`}
                        aria-haspopup="dialog" onClick={() => openDeliveryReview(invoice.id)}>{invoice.customerName}</button></td>
                      <td className="trip-invoice-amount">{money(invoice.netTotal)}
                        {summary.appliedReturnCredit > 0 && <small>Return −{money(summary.appliedReturnCredit)}</small>}
                      </td>
                      <td className="trip-invoice-amount trip-invoice-payable-column"><strong style={{ fontWeight: 700, color: '#0f172a' }}>{money(displayTotalToPay)}</strong>
                        {prevOutstanding > 0 && <small style={{ color: '#b45309', fontWeight: 500 }}>+ Outst: {money(prevOutstanding)}</small>}
                        {prevAdvance > 0 && <small style={{ color: '#15803d', fontWeight: 500 }}>− Adv: {money(prevAdvance)}</small>}
                        {terms && <small>{methodLabel(terms.method)} · {money(terms.amount)}</small>}
                      </td>
                      <td className="trip-invoice-status-column">
                        <StatusBadge status={status} label={invoiceStatusLabels[status]} />
                      </td>
                      <td>{outcomeNote || (outcome === 'DELIVERED' && decision?.reason ? decision.reason : '—')}
                        {outcome === 'NOT_DELIVERED' && decision.reason && <small><strong>Reason</strong> {decision.reason}</small>}
                      </td>
                    </tr>
                  );
                })}
                {visible.length === 0 && <SalesTableEmptyState colSpan={6}
                  title={!invoices.length ? 'No invoices on this trip' : statusFilter === 'ALL' ? 'No invoices match your search' : 'No invoices match your filters'} />}
              </tbody>
            </table>
            {recordedReturns.length > 0 && (
              <section className="trip-return-list" aria-label="Recorded trip returns">
                <h2>Recorded Sales Returns</h2>
                <ul className="trip-records">{recordedReturns.map(row => <li key={row.id}>
                  <span>{row.returnNumber}<small>{row.customerName}</small></span><strong>{money(row.amount)}</strong>
                </li>)}</ul>
              </section>
            )}
            {rejected.length > 0 && (
              <section className="trip-return-list" aria-label="Rejected goods">
                <h2>Rejected Goods for Hand-back</h2>
                <ul className="trip-records">{rejected.map(row => <li key={row.id}>
                  <span>{row.returnNumber}<small>{row.customerName}</small>
                    {row.items?.map(item => <small key={item.id}>{item.productName} · {item.quantity}</small>)}
                  </span>
                </li>)}</ul>
              </section>
            )}
          </div>
        </section>
      </div>

      <footer className="grn-form-actions trip-activity-footer">
        <div className="trip-activity-footer-summary">
          <dl className="trip-activity-totals" aria-label="Trip activity totals" aria-live="polite">
            <div><dt>Total amount to pay</dt><dd>{money(totalAmountToPay)}</dd></div>
            <div><dt>Payments collected</dt><dd title={`Cash in vehicle ${money(cash)}`}>{money(collected)}</dd></div>
          </dl>
          <div className="trip-arrival-status" role="status">
            {trip.reportedArrivalTime && <span>Arrival reported <strong>{normalizeScheduleDateTime(trip.reportedArrivalTime).replace('T', ' ')}</strong></span>}
            {!undecided && missingTerms > 0 && <span>{missingTerms} delivered {missingTerms === 1 ? 'invoice needs' : 'invoices need'} payment or terms.</span>}
          </div>
        </div>
        <button className="btn btn-glass erp-button" type="button" disabled={busy} onClick={onClose}>Close</button>
        {(canComplete || allowedToRecord) && <button className="btn btn-primary erp-button erp-button-primary" type="button"
          disabled={busy || refreshing || Boolean(refreshError) || savingOutcome !== null || undecided > 0 || missingTerms > 0}
          onClick={() => { setArrivalError(''); setDialog({ type: 'arrival', snapshot: live }); }}><CheckCircle2 size={15}/>Complete Delivery</button>}
      </footer>

      {selected && dialog.type === 'choice' && (
        <DeliveryOutcomeChoiceDialog
          invoice={selected}
          balance={summaries[selected.id]?.outstanding ?? Number(selected.balanceAmount || 0)}
          summary={summaries[selected.id]}
          outstandingInvoices={selectedRow?.outstandingInvoices || []}
          onDelivered={() => { setOutcomeError(null); setDialog({ type: 'invoice', invoiceId: selected.id, from: 'choice' }); }}
          onNotDelivered={() => { setOutcomeError(null); setDialog({ type: 'not-delivered', invoiceId: selected.id, from: 'choice' }); }}
          onClose={() => setDialog(null)}
        />
      )}
      {selected && dialog.type === 'invoice' && (
        <InvoiceDeliveryDialog key={selected.id} trip={trip} invoice={selected}
          balance={summaries[selected.id]?.outstanding ?? Number(selected.balanceAmount || 0)}
          summary={summaries[selected.id]}
          outstandingInvoices={selectedRow?.outstandingInvoices || []}
          records={collectionsByInvoice[selected.id] || []} outcome={selectedOutcome}
          customerReturns={recordedReturns.filter(row => row.customerId === selected.customerId)}
          customerReturnDraft={returnDrafts.find(row => row.customerId === selected.customerId) || null}
          settlementIncomplete={needsTerms(selected.id)} canReview={allowedToRecord} canPay={canPay} canReturn={canReturn}
          canReopen={canComplete} outcomeBusy={savingOutcome !== null}
          outcomeError={outcomeError?.invoiceId === selected.id ? outcomeError.message : ''}
          onOutcome={async outcome => {
            if (await saveOutcome(selected.id, outcome) && outcome === 'DELIVERED') {
              setDialog(null);
            }
          }}
          onConfirmDelivered={() => changeInvoiceStep('confirm-delivered')}
          onOpenPayment={() => changeInvoiceStep('payment')}
          onOpenReturn={() => changeInvoiceStep('return')}
          onClose={() => {
            if (dialog.from === 'choice' && selectedOutcome === 'PENDING') changeInvoiceStep('choice');
            else setDialog(null);
          }} />
      )}
      {selected && dialog.type === 'payment' && canPay && selectedOutcome === 'PENDING' && (
        <PaymentDialog key={`pay-${selected.id}`} trip={trip} invoice={selected}
          balance={summaries[selected.id]?.outstanding ?? Number(selected.balanceAmount || 0)}
          summary={summaries[selected.id]}
          outstandingInvoices={selectedRow?.outstandingInvoices || []}
          records={collectionsByInvoice[selected.id] || []}
          onClose={() => changeInvoiceStep('invoice')}
          onSaved={onCollectionChange}
          onRemoved={id => onCollectionChange(null, id)} />
      )}
      {selected && dialog.type === 'return' && canReturn && selectedOutcome === 'PENDING' && (
        <ReturnDialog key={`ret-${selected.id}`} trip={trip} invoice={selected}
          initialDraft={returnDrafts.find(row => row.customerId === selected.customerId) || null}
          onClose={() => changeInvoiceStep('invoice')}
          onSaved={draft => { onReturnDraftSaved(draft); changeInvoiceStep('invoice'); }} />
      )}
      {selected && dialog.type === 'confirm-delivered' && (
        <ConfirmDeliveredDialog invoice={selected}
          busy={savingOutcome !== null}
          error={outcomeError?.invoiceId === selected.id ? outcomeError.message : ''}
          onClose={() => changeInvoiceStep('invoice')}
          onConfirm={async remark => {
            if (await saveOutcome(selected.id, 'DELIVERED', remark)) setDialog(null);
          }} />
      )}
      {selected && dialog.type === 'not-delivered' && (
        <NotDeliveredDialog invoice={selected} hasEntries={Boolean(collectionsByInvoice[selected.id]?.length)}
          busy={savingOutcome !== null}
          error={outcomeError?.invoiceId === selected.id ? outcomeError.message : ''}
          onClose={backFromNotDelivered} onReviewPayments={() => changeInvoiceStep('invoice')}
          onConfirm={async reason => {
            if (await saveOutcome(selected.id, 'NOT_DELIVERED', reason)) setDialog(null);
          }} />
      )}
      {dialog?.type === 'arrival' && (
        <ArrivalDialog trip={dialog.snapshot.trip} canComplete={canComplete}
          needsHandBack={Boolean(dialog.snapshot.trip.rejectedReturns?.length)}
          busy={busy || arrivalSaving} error={canComplete ? error : arrivalError}
          onSave={saveArrival} onClose={() => setDialog(null)} />
      )}
    </section>
  );
}
