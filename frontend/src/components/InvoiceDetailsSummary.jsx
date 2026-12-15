import React from 'react';
import StatusBadge from './StatusBadge';
import {invoicePaymentLabel} from '../utils/invoicePaymentDisplay';
import {invoiceAccountSummary} from '../utils/invoiceAccountSummary';

const money = value => `LKR ${Number(value || 0).toLocaleString('en-LK', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;

export default function InvoiceDetailsSummary({invoice}) {
  const notes = String(invoice.notes || '').trim();
  const generatedReferences = notes.match(/^Held bills:[ \t]*([^\r\n\[]*)/i);
  const billNumbers = [...new Set([
    ...(invoice.sourceHeldNumbers || []),
    ...(invoice.sourceHeldBills || []).map(bill => bill.number),
    ...(invoice.warehouseSections || []).map(section => section.billNumber),
  ].filter(Boolean))];
  const references = billNumbers.length ? billNumbers.join(', ') : generatedReferences?.[1]?.trim();
  const warehouses = [...new Set((invoice.warehouseSections || []).map(section => section.warehouseName))].filter(Boolean).join(', ') || invoice.warehouseName;
  const phone = invoice.customerPhone || invoice.customer?.phone;
  const address = invoice.customerAddress || invoice.customer?.address;
  const method = invoicePaymentLabel(invoice);
  const customerName = invoice.customerName || invoice.customer?.name || 'Walk-in Customer';
  const account = invoiceAccountSummary(invoice);
  const carriedOutstandings = (invoice.carriedOutstandings || []).filter(e => Number(e.amount ?? e.currentRemaining ?? 0) > 0);
  const carriedOutstandingTotal = carriedOutstandings.reduce((sum, e) => sum + Number(e.amount ?? e.currentRemaining ?? 0), 0);
  const displayCarryOutstanding = account.carryOutstanding > 0 ? account.carryOutstanding : (account.carryAdvance > 0 ? 0 : carriedOutstandingTotal);
  const carriedAdvances = (invoice.carriedAdvances || []).filter(e => Number(e.amount ?? e.currentRemaining ?? 0) > 0);
  const carriedAdvanceTotal = carriedAdvances.reduce((sum, e) => sum + Number(e.amount ?? e.currentRemaining ?? 0), 0);
  const displayCarryAdvance = account.carryAdvance > 0 ? account.carryAdvance : (displayCarryOutstanding > 0 ? 0 : carriedAdvanceTotal);
  const showCarryOrigins = displayCarryAdvance > 0 || displayCarryOutstanding > 0;
  const immutableTotalToPay = Math.max(0, account.netTotal + displayCarryOutstanding - displayCarryAdvance - (!showCarryOrigins ? account.advanceApplied : 0));
  const immutableAdvanceRemaining = Math.max(0, displayCarryAdvance - displayCarryOutstanding - account.netTotal);
  const finalBalanceLabel = immutableAdvanceRemaining > 0 ? 'Advance Available' : (showCarryOrigins ? 'Total Amount to Pay' : 'Net Invoice Total');
  const finalBalanceAmount = immutableAdvanceRemaining > 0 ? immutableAdvanceRemaining : immutableTotalToPay;

  return (
    <section className="invoice-details-card invoice-header-summary" aria-label="Customer and invoice details">
      {/* ── Section 1: Customer Details ── */}
      <section className="invoice-header-customer" aria-label="Customer Details">
        <div className="invoice-meta-label">Customer Details</div>
        <div className="invoice-customer-identity">
          <div className="invoice-customer-heading">
            <h4>{customerName}</h4>
            {invoice.customerCode && <span className="invoice-customer-code">{invoice.customerCode}</span>}
          </div>
        </div>
        {address && (
          <p className="invoice-header-line invoice-customer-address">
            <span>{address}</span>
          </p>
        )}
        {phone && (
          <p className="invoice-header-line">
            <span className="invoice-meta-sublabel">Phone:</span>{' '}
            <a href={`tel:${phone}`}>{phone}</a>
          </p>
        )}
        {invoice.customerDeliveryRouteName && (
          <p className="invoice-header-line">
            <span className="invoice-route-tag">Route: {invoice.customerDeliveryRouteName}</span>
          </p>
        )}
      </section>

      {/* ── Section 2: Invoice Details ── */}
      <section className="invoice-header-context" aria-label="Invoice Details">
        <div className="invoice-meta-label">Invoice Details</div>
        <p className="invoice-header-line">
          <span className="invoice-meta-sublabel">Prepared by</span>{' '}
          <strong>{invoice.createdByName || invoice.createdBy || invoice.salesmanName || '—'}</strong>
        </p>
        {warehouses && (
          <p className="invoice-header-line">
            <span className="invoice-meta-sublabel">Warehouse</span>{' '}
            <strong>{warehouses}</strong>
          </p>
        )}
        <p className="invoice-header-line">
          <span className="invoice-meta-sublabel">Delivery</span>{' '}
          <strong>{invoice.deliveryNumber || invoice.odnNumber || 'Delivery trip not assigned'}</strong>
        </p>
        {references && (
          <div className="invoice-header-bills" aria-label="Onhold Bills">
            <span className="invoice-meta-sublabel">Source Bills:</span>
            {references.split(',').map(number => (
              <span key={number.trim()} className="invoice-bill-pill">
                {number.trim()}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* ── Section 3: Payment Details ── */}
      <section className="invoice-header-payment" data-payment-blank="true" aria-label="Payment Details">
        <div className="invoice-meta-label">Payment Details</div>
        {(finalBalanceAmount > 0 || account.netTotal > 0) && <div className="invoice-balance-card">
          <div className="invoice-balance-heading">
            <span className="invoice-balance-caption">{finalBalanceLabel}</span>
          </div>
          <strong className="invoice-balance-amount">{money(finalBalanceAmount)}</strong>
        </div>}
        {account.pendingReturnCredit>0 && <div className="invoice-balance-card">
          <div className="invoice-balance-heading">
            <span className="invoice-balance-caption" title="Sales return credit above this invoice total; remains as Return Credit after delivery">Pending Return Credit</span>
          </div>
          <strong className="invoice-balance-amount">{money(account.pendingReturnCredit)}</strong>
          <small className="invoice-meta-sublabel">Remains as Return Credit after delivery</small>
        </div>}
        <div className="invoice-payment-breakdown">
          {(displayCarryOutstanding>0 || displayCarryAdvance>0) && <div className="invoice-payment-line"><span className="invoice-meta-sublabel">Invoice Total</span><strong>{money(account.netTotal)}</strong></div>}
          {(displayCarryAdvance>0 || displayCarryOutstanding>0) && <div className="invoice-payment-line"><span title="Remaining unpaid balance on added invoices, after offsetting available advance">{displayCarryAdvance>0?'Advance brought forward':'Previous Outstanding'}</span><strong>{money(displayCarryAdvance>0?displayCarryAdvance:displayCarryOutstanding)}</strong></div>}
          {!showCarryOrigins && account.advanceApplied>0 && <div className="invoice-payment-line"><span>Advance Applied</span><strong>{money(account.advanceApplied)}</strong></div>}
        </div>
      </section>
    </section>
  );
}
