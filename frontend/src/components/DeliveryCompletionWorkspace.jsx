import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CircleX, CreditCard, Edit2, RotateCcw, Trash2, X } from 'lucide-react';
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
const methods = [['CASH', 'Cash'], ['CHEQUE', 'Cheque'], ['BANK_TRANSFER', 'Bank transfer'], ['CARD', 'Card'], ['ONLINE', 'Online'], ['CREDIT', 'Credit'], ['BILL_TO_BILL', 'Bill to bill']];
const isDeferred = method => method === 'CREDIT' || method === 'BILL_TO_BILL';
const methodLabel = method => methods.find(([code]) => code === method)?.[1] || method;
const invoiceStatusLabels = { IN_TRANSIT: 'On Delivery', DELIVERED: 'Delivered', NOT_DELIVERED: 'Not Delivered' };
const invoiceStatus = outcome => !outcome || outcome === 'PENDING' ? 'IN_TRANSIT' : outcome;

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

  const paymentBreakdowns = summary?.paymentBreakdowns || {};
  const meetsMinimum = previousOutstandingRemaining <= 0
    || (!deferred && Number(amount) >= previousOutstandingRemaining);
  const valid = method && amountValidFormat && meetsMinimum
    && (!needsReference || reference.trim()) && (!deferred || (!hasTerms && Number(amount) === balance));

  const remove = async id => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await deliveryApi.removeCollection(trip.id, id);
      onRemoved(id);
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
      key.current ||= crypto.randomUUID();
      const response = await deliveryApi.recordCollection(trip.id, invoice.id, {
        amount: Number(amount),
        method,
        reference: reference.trim() || null,
        settlePreviousOutstanding: !deferred && (outstandingInvoices.length > 0 || previousOutstanding > 0),
      }, key.current);
      onSaved(unwrap(response));
      setAmount('');
      setMethod('');
      setReference('');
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
          <h2 id="trip-payment-dialog-title" className="erp-dialog-title">{records.length ? 'Edit Payment' : 'Add Payment'} · {invoice.invoiceNumber}</h2>
          <p>{[invoice.customerName, invoice.customerAddress].filter(Boolean).join(' · ')}</p>
        </div>
        <button type="button" className="onhold-review-close" aria-label="Close payment" disabled={busy} onClick={onClose}><X size={18}/></button>
      </header>
      <form className="trip-payment-dialog-form" onSubmit={save}>
        <dl className="trip-payment-dialog-summary" aria-label="Payment amount summary">
          <div className="trip-payment-summary-total"><dt>Remaining to collect</dt><dd>{money(totalRemaining)}</dd></div>
          {previousOutstandingRemaining > 0 && <>
            <div><dt>This invoice balance</dt><dd>{money(balance)}</dd></div>
            <div><dt>Previous invoice balance</dt><dd>{money(previousOutstandingRemaining)}</dd></div>
          </>}
        </dl>
        <p className={`trip-min-payment-alert${previousOutstandingRemaining > 0 ? ' trip-entry-error' : ' is-clear'}`} role="status">
          Collect at least {money(minimumToDeliver)} ({money(previousOutstandingRemaining)} more needed) to clear previous outstanding before marking Delivered.
        </p>

        {records.length > 0 && (
          <ul className="trip-records" aria-label="Recorded invoice payments and terms">
            {records.map(record => {
              const breakdown = !isDeferred(record.method) ? (paymentBreakdowns[record.id] || []) : [];
              return (
              <li key={record.id}>
                <span>{methodLabel(record.method)}{isDeferred(record.method) && <small>Unpaid balance</small>}{record.reference && <small>{record.reference}</small>}
                  {(outstandingInvoices.length > 0 || previousOutstanding > 0) && breakdown.length > 0 && (
                    <small className="trip-payment-allocation-note">
                      Applied to: {breakdown.map(part => `${part.invoiceNumber} (${money(part.amount)})`).join(' · ')}
                    </small>
                  )}
                </span>
                <strong>{money(record.amount)}</strong>
                {(removing === record.id
                  ? <button type="button" className="erp-button" disabled={busy} onClick={() => remove(record.id)}>Confirm removal</button>
                  : <button type="button" className="erp-table-icon-action" aria-label={`Remove ${methodLabel(record.method)} entry of ${money(record.amount)}`} disabled={busy} onClick={() => setRemoving(record.id)}><Trash2 size={16}/></button>)}
              </li>
              );
            })}
          </ul>
        )}
        <fieldset disabled={busy} className="trip-payment-fields">
          <div className="trip-payment-field-group">
            <label htmlFor="trip-payment-method">Payment method</label>
            <FilterSelect
              id="trip-payment-method"
              variant="field"
              searchable={false}
              aria-label="Payment method"
              value={method}
              required
              disabled={busy}
              popupStyle={{ zIndex: 2300 }}
              onChange={event => {
                const next = event.target.value;
                setMethod(next);
                if (isDeferred(next)) setAmount(balance.toFixed(2));
              }}
            >
              <option value="">Select a method</option>
              {methods.map(([code, label]) => <option key={code} value={code} disabled={isDeferred(code) && (hasTerms || balance <= 0 || previousOutstandingRemaining > 0)}>{label}</option>)}
            </FilterSelect>
          </div>
          <label>{deferred ? 'Amount left unpaid' : 'Amount collected'}
            <input className="erp-field" inputMode="decimal" value={amount} aria-invalid={amountInvalid || undefined} onChange={handleAmountChange} required />
            {amountInvalid && <small className="purchasing-status-error">Enter a positive number (up to 2 decimal places).</small>}
          </label>
          <label className="trip-payment-reference">Reference{needsReference ? ' *' : ''}
            <input className="erp-field" value={reference} maxLength={100} required={needsReference} onChange={event => setReference(event.target.value)} />
          </label>
          <button className="btn btn-primary erp-button erp-button-primary trip-record-payment" type="submit" disabled={busy || !valid}>
            {busy ? 'Recording…' : deferred ? 'Record Payment Terms' : 'Record Payment'}
          </button>
          {deferred && <p className="trip-arrival-guidance">Record the full remaining balance ({money(balance)}) on these terms.</p>}
        </fieldset>
        {error && <p className="trip-entry-error" role="alert">{error}</p>}
      </form>
    </dialog>
  );
}

function InvoiceSettlementTable({ invoice, balance, summary, priorItems = [] }) {
  const appliedReturnCredit = Number(summary?.appliedReturnCredit || 0);
  const paidMoreAmount = Number(summary?.paidMoreAmount ?? summary?.advance ?? 0);
  const currentPaidNow = Number(summary?.collectedForInvoice || 0);
  const advanceUsed = Number(summary?.advanceUsed || 0);
  return (
    <div className="erp-table-frame trip-outstanding-table-frame">
      <table className="erp-table trip-outstanding-table" aria-label="Outstanding invoices breakdown">
        <thead>
          <tr>
            <th>Invoice #</th>
            <th>Date</th>
            <th className="erp-table-number">Balance</th>
            <th className="erp-table-number">Paid</th>
            <th className="erp-table-number">Remaining</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {priorItems.map(prior => (
            <tr key={prior.invoiceId}>
              <td><strong>{prior.invoiceNumber}</strong><small>Previous invoice</small></td>
              <td>{prior.invoiceDate || '—'}</td>
              <td className="erp-table-number">{money(prior.balanceAmount)}</td>
              <td className="erp-table-number">{money(prior.paidNow)}</td>
              <td className="erp-table-number">{money(prior.remaining)}</td>
              <td><StatusBadge status={prior.status === 'PAID' ? 'PAID' : prior.status === 'PARTIAL' ? 'PARTIAL' : 'PENDING'} label={prior.status === 'PAID' ? 'Paid' : prior.status === 'PARTIAL' ? 'Partial' : 'Unpaid'} /></td>
            </tr>
          ))}
          <tr className="trip-outstanding-current-row">
            <td><strong>{invoice.invoiceNumber}</strong><small>Current delivery{appliedReturnCredit > 0 ? ` · Return −${money(appliedReturnCredit)}` : ''}{advanceUsed > 0 ? ` · Advance −${money(advanceUsed)}` : ''}</small></td>
            <td>{invoice.invoiceDate || '—'}</td>
            <td className="erp-table-number">{money(summary?.due ?? balance)}</td>
            <td className="erp-table-number">{money(currentPaidNow)}{paidMoreAmount > 0 && <small className="trip-paid-more-note">+{money(paidMoreAmount)} extra</small>}</td>
            <td className="erp-table-number">{money(balance)}</td>
            <td><StatusBadge status={paidMoreAmount > 0 ? 'PAID_MORE' : balance <= 0 ? 'PAID' : (currentPaidNow > 0 || advanceUsed > 0) ? 'PARTIAL' : 'PENDING'} label={paidMoreAmount > 0 ? 'Overpaid' : balance <= 0 ? 'Paid' : (currentPaidNow > 0 || advanceUsed > 0) ? 'Partial' : 'Unpaid'} /></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function InvoiceDeliveryDialog({ trip, invoice, balance, summary, outstandingInvoices = [], records, customerReturns, customerReturnDraft = null, outcome, settlementIncomplete,
  canReview, canPay, canReturn, canReopen, outcomeBusy, outcomeError, onOutcome, onOpenPayment, onOpenReturn, onClose }) {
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
          Collect at least {money(minimumToDeliver)} ({money(previousOutstandingRemaining)} more needed) to clear previous outstanding before marking Delivered.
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
          {customerReturnDraft?.lines?.length > 0 && (
            <div className="trip-return-draft-box">
              <h3>Sent for Sales Return Review</h3>
              <ul className="trip-records" aria-label="Pending sales return review items">
                {customerReturnDraft.lines.map((line, idx) => (
                  <li key={`draft-line-${line.invoiceItemId || line.productId || idx}`}>
                    <span>
                      {line.productName || 'Returned item'}
                      <small>{line.conditionType === 'RESTOCKABLE' ? 'Good Return' : line.conditionType === 'DAMAGED' ? 'Damaged' : 'Rejected'} · Qty {line.quantity}{line.reason ? ` · ${line.reason}` : ''}</small>
                    </span>
                    <StatusBadge status="PENDING" label="Pending Review" />
                  </li>
                ))}
              </ul>
            </div>
          )}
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
            disabled={disabled || settlementIncomplete || priorShortfall} onClick={() => onOutcome('DELIVERED')}>Mark Delivered</button>
        )}
        {canReopen && outcome === 'DELIVERED' && (
          <button className="btn btn-primary erp-button erp-button-primary trip-edit-delivery-button" type="button" disabled={disabled}
            onClick={() => onOutcome('PENDING')}><Edit2 size={15}/>Edit Delivery</button>
        )}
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
  const reasonError = !hasEntries && !trimmedReason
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
          ? 'Remove the recorded payments or payment terms before returning this invoice to Pending Delivery.'
          : 'The invoice will return to Pending Delivery and can be scheduled on another trip.'}</p>
        {!hasEntries && <label className="purchasing-status-reason">
          <span>Reason for not delivering <span className="purchasing-status-required">*</span></span>
          <textarea className="erp-field" value={reason} maxLength={1000} disabled={busy} required
            aria-label="Reason for not delivering" aria-invalid={Boolean(touched && reasonError)}
            placeholder="Explain why this invoice was not delivered..."
            onChange={event => { setTouched(true); setReason(event.target.value); }} />
          {touched && reasonError && <small className="purchasing-status-error">{reasonError}</small>}
        </label>}
        {error && <p className="trip-entry-error" role="alert">{error}</p>}
      </div>
      <footer>
        <button className="btn btn-glass erp-button" type="button" autoFocus disabled={busy} onClick={onClose}>Back</button>
        <button className="supplier-status-confirm" type="button" disabled={busy || (!hasEntries && Boolean(reasonError))}
          onClick={() => {
            if (hasEntries) { onReviewPayments(); return; }
            setTouched(true);
            if (reasonError) return;
            onConfirm(trimmedReason);
          }}>
          {busy ? 'Saving…' : hasEntries ? 'Review Payments' : 'Return to Pending'}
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
        setLive(updated);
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
  const invoiceValue = invoices.reduce((total, { invoice }) => total + Number(invoice.netTotal || 0), 0);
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
      setLive(previous => ({ ...previous, outcomes: [
        ...(previous.outcomes || []).filter(row => row.invoiceId !== invoiceId), updated,
      ] }));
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
                <th scope="col" className="trip-invoice-amount trip-invoice-balance-column">Previous balance</th>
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
                      <td className="trip-invoice-amount trip-invoice-balance-column">
                        {prevOutstanding > 0 ? (
                          <>
                            {money(prevOutstanding)}
                            <small>Outstanding</small>
                            {prevAdvance > 0 && <small>Advance −{money(prevAdvance)}</small>}
                          </>
                        ) : prevAdvance > 0 ? (
                          <>
                            −{money(prevAdvance)}
                            <small>Advance</small>
                          </>
                        ) : (
                          money(0)
                        )}
                      </td>
                      <td className="trip-invoice-amount trip-invoice-payable-column">{money(summary.totalToPay)}
                        {summary.collected > 0 && <small>Collected {money(summary.collected)}</small>}
                        {summary.advance > 0 && <small className="trip-paid-more-note">Overpaid ({money(summary.advance)})</small>}
                        {terms && <small>{methodLabel(terms.method)} · {money(terms.amount)}</small>}
                      </td>
                      <td className="trip-invoice-status-column">
                        <StatusBadge status={status} label={invoiceStatusLabels[status]} />
                      </td>
                      <td>{outcomeNote || '—'}
                        {outcome === 'NOT_DELIVERED' && decision.reason && <small><strong>Reason</strong> {decision.reason}</small>}
                      </td>
                    </tr>
                  );
                })}
                {visible.length === 0 && <SalesTableEmptyState colSpan={7}
                  title={!invoices.length ? 'No invoices on this trip' : statusFilter === 'ALL' ? 'No invoices match your search' : 'No invoices match your filters'} />}
              </tbody>
            </table>
            {returnDrafts.length > 0 && (
              <section className="trip-return-list" aria-label="Pending sales return review">
                <h2>Sales Returns Sent for Review</h2>
                <ul className="trip-records">{returnDrafts.map(row => <li key={`draft-${row.id || row.customerId}`}>
                  <span>{row.customerName || `Customer #${row.customerId}`}<small>{row.invoiceNumber ? `${row.invoiceNumber} · ` : ''}{row.lines?.length || 0} {(row.lines?.length || 0) === 1 ? 'item' : 'items'}</small></span>
                  <StatusBadge status="PENDING" label="Pending Review" />
                </li>)}</ul>
              </section>
            )}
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
            <div><dt>Invoice value</dt><dd>{money(invoiceValue)}</dd></div>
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
