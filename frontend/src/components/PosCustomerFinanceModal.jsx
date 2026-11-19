import React, {useEffect, useMemo, useRef, useState} from 'react';
import {AlertCircle, AlertTriangle, ArrowRight, Banknote, CheckCircle, CreditCard, Phone, RotateCcw, ShieldCheck, X} from 'lucide-react';
import {createPortal} from 'react-dom';
import {paymentApi, salesApi} from '../api/apiClient';
import {customerAccountPosition} from '../utils/customerAccountPosition';
import {posMoney} from './PosRangeProgress';
import './PurchaseInspectionModal.css';
import './PosCustomerOutstandingModal.css';

const paymentRows = response => {
  const data = response?.data?.data ?? response?.data;
  return Array.isArray(data) ? data : data?.content || [];
};

const paymentDate = value => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('en-GB');
};

const paymentStatus = value => String(value || 'ACTIVE').replaceAll('_', ' ');

export default function PosCustomerFinanceModal({
  isOpen,
  mode,
  customer,
  accountPosition,
  canManageCredit = false,
  onConfigureCredit,
  onClose,
}) {
  const dialogRef = useRef(null);
  const [advances, setAdvances] = useState([]);
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const isAdvance = mode === 'ADVANCE';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && !dialog.open) dialog.showModal();
    else if (!isOpen && dialog.open) dialog.close();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !customer?.id) return;
    let alive = true;
    const load = async () => {
      setLoading(true);
      setError('');
      setAdvances([]);
      setAccount(null);
      try {
        const accountRequest = salesApi.getCustomerAccount(customer.id).catch(() => null);
        if (isAdvance) {
          const response = await paymentApi.search({
            customerId: customer.id,
            paymentType: 'ADVANCE',
            sort: 'paymentDate,desc',
          });
          if (alive) {
            setAdvances(paymentRows(response).filter(payment =>
              (!payment.customerId || String(payment.customerId) === String(customer.id)) &&
              (!payment.paymentType || String(payment.paymentType).toUpperCase() === 'ADVANCE')
            ));
          }
        }
        const accountResponse = await accountRequest;
        if (alive && accountResponse) setAccount(accountResponse.data?.data ?? accountResponse.data);
      } catch {
        if (alive) setError('Could not load advance payments. Please try again.');
      } finally {
        if (alive) setLoading(false);
      }
    };
    load();
    return () => { alive = false; };
  }, [isOpen, isAdvance, customer?.id, revision]);

  const position = useMemo(() => customerAccountPosition({
    outstandingBalance: account?.outstandingBalance ?? accountPosition?.outstanding ?? customer?.currentBalance ?? 0,
    advanceBalance: account?.advanceBalance ?? accountPosition?.advance ?? customer?.advanceBalance ?? 0,
  }), [account, accountPosition, customer]);
  const creditLimit = Number(customer?.creditLimit || 0);
  const availableCredit = Math.max(0, creditLimit - position.outstanding);
  const hasCreditLimit = creditLimit > 0;
  const creditUsed = Math.min(position.outstanding, creditLimit);
  const creditUtilization = hasCreditLimit ? Math.round(position.outstanding / creditLimit * 100) : 0;
  const creditTrackPercent = hasCreditLimit ? Math.min(100, Math.max(0, position.outstanding / creditLimit * 100)) : 0;
  const overLimit = Math.max(0, position.outstanding - creditLimit);
  const creditHealth = !hasCreditLimit ? {level: 'none', label: 'Limit not assigned'}
    : position.outstanding <= 0 ? {level: 'clear', label: 'Fully available'}
    : creditUtilization <= 60 ? {level: 'healthy', label: 'Healthy'}
    : creditUtilization <= 85 ? {level: 'watch', label: 'Watch balance'}
    : creditUtilization <= 100 ? {level: 'near', label: 'Near limit'}
    : {level: 'over', label: 'Over limit'};

  if (!isOpen) return null;
  return createPortal(
    <dialog
      ref={dialogRef}
      className={`pos-outstanding-dialog pos-finance-dialog purchase-inspection purchase-inspection-toolbar-layout ${isAdvance ? 'pos-advance-dialog' : 'pos-credit-dialog'}`}
      aria-labelledby="pos-finance-modal-title"
      closedby="any"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
      }}
    >
      <header className="purchase-inspection-header purchase-inspection-header-details">
        <div className="purchase-inspection-header-main">
          <div className="purchase-inspection-title">
            <div className="grn-inspection-symbol">{isAdvance ? <Banknote size={22} strokeWidth={1.7}/> : <CreditCard size={22} strokeWidth={1.7}/>}</div>
            <h2 id="pos-finance-modal-title" className="erp-dialog-title">{isAdvance ? 'Advance Balance' : 'Credit Limit'}</h2>
          </div>
          <div className="purchase-inspection-header-controls"><button type="button" className="purchase-inspection-close" aria-label="Close dialog" onClick={onClose}><X size={18}/></button></div>
        </div>
        <section className="pos-out-summary purchase-inspection-details-card" aria-label="Customer account summary">
          <div className="pos-out-customer">
            <div className="pos-out-customer-name"><strong>{customer?.name}</strong></div>
            <div className="pos-out-customer-meta">{customer?.customerCode && <span>{customer.customerCode}</span>}{customer?.phone && <span><Phone size={12}/>{customer.phone}</span>}</div>
          </div>
          <dl className="pos-out-finances">
            {isAdvance ? <>
              <div><dt>Available Advance</dt><dd className="pos-finance-positive">{posMoney(position.advance)}</dd></div>
              <div><dt>Outstanding</dt><dd>{posMoney(position.outstanding)}</dd></div>
            </> : <>
              <div><dt>Approved Limit</dt><dd>{hasCreditLimit ? posMoney(creditLimit) : 'Not assigned'}</dd></div>
              <div><dt>Outstanding Bal</dt><dd className={position.outstanding > 0 ? 'pos-out-due' : ''}>{posMoney(position.outstanding)}</dd></div>
            </>}
          </dl>
        </section>
      </header>

      {isAdvance ? (
        <div className="pos-out-content purchase-inspection-items">
          <div className="pos-out-body purchase-inspection-table erp-table-scroll erp-table-frame">
            <table className="erp-table pos-advance-table">
              <thead><tr><th>Advance voucher</th><th>Source invoice</th><th>Date</th><th className="pos-out-number">Invoice amount</th><th className="pos-out-number">Amount paid</th><th className="pos-out-number">Advance created</th><th className="pos-out-number">Used</th><th className="pos-out-number">Available</th><th>Status</th></tr></thead>
              <tbody>
                {!loading && !error && advances.map((payment, index) => {
                  const original = Number(payment.amount || 0);
                  const available = Number(payment.availableAmount ?? original);
                  const used = Number(payment.allocatedAmount ?? Math.max(0, original - available));
                  const invoiceAmount = payment.sourceInvoiceAmount == null ? null : Number(payment.sourceInvoiceAmount);
                  const collectedAmount = Number(payment.collectedAmount ?? original);
                  return <tr key={payment.id || payment.paymentNumber || index}>
                    <td><strong>{payment.voucherNo || payment.paymentNumber || '—'}</strong>{payment.referenceNumber && <small>{payment.referenceNumber}</small>}</td>
                    <td>{payment.sourceInvoiceNumber ? <><strong>{payment.sourceInvoiceNumber}</strong>{payment.sourcePaymentNumber && <small>Receipt: {payment.sourcePaymentNumber}</small>}</> : <span className="pos-finance-direct">Direct advance</span>}</td>
                    <td>{paymentDate(payment.paymentDate || payment.createdAt)}</td>
                    <td className="pos-out-number">{invoiceAmount == null ? '—' : posMoney(invoiceAmount)}</td>
                    <td className="pos-out-number"><strong>{posMoney(collectedAmount)}</strong></td>
                    <td className="pos-out-number">{posMoney(original)}</td>
                    <td className="pos-out-number">{posMoney(used)}</td>
                    <td className="pos-out-number"><strong>{posMoney(available)}</strong></td>
                    <td><span className="pos-finance-status">{paymentStatus(payment.status)}</span></td>
                  </tr>;
                })}
                {(loading || error || !advances.length) && <tr><td colSpan="9" className="pos-finance-empty-cell">
                  {loading ? <div className="pos-out-message" role="status"><RotateCcw size={20} className="animate-spin"/>Loading advance payments...</div>
                    : error ? <div className="pos-out-message" role="alert"><AlertCircle size={22}/><p>{error}</p><button className="erp-button btn-glass" onClick={() => setRevision(value => value + 1)}>Try again</button></div>
                    : <div className="pos-out-message"><strong>No advance payments found</strong><span>This customer has no recorded advance-payment transactions.</span></div>}
                </td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="pos-credit-content purchase-inspection-items">
          {!hasCreditLimit ? <div className="pos-credit-empty">
            <div className="pos-credit-empty-message">
              <div className="pos-credit-empty-icon"><CreditCard size={28}/></div>
              <div><h3>No credit limit assigned</h3><p>Add an approved limit to see how much the customer has used and how much remains available.</p></div>
            </div>
            <div className="pos-credit-empty-balance"><span>Current outstanding balance</span><strong>{posMoney(position.outstanding)}</strong></div>
          </div> : <section className="pos-credit-ledger" data-health={creditHealth.level} aria-label="Credit allocation">
            <div className="pos-credit-ledger-top">
              <div className="pos-credit-balance-copy">
                <span className="pos-credit-health">{creditHealth.level === 'over' || creditHealth.level === 'near' ? <AlertTriangle size={14}/> : creditHealth.level === 'clear' ? <CheckCircle size={14}/> : <ShieldCheck size={14}/>} {creditHealth.label}</span>
                <h3>{overLimit > 0 ? `${posMoney(overLimit)} over the approved limit` : `${posMoney(availableCredit)} available`}</h3>
                <p>{overLimit > 0 ? `Outstanding is ${creditUtilization}% of the approved credit limit.` : `The customer has used ${creditUtilization}% of the approved credit limit.`}</p>
              </div>
              <div className="pos-credit-utilization" aria-label={`${creditUtilization}% of credit used`}><strong>{creditUtilization}%</strong><span>used</span></div>
            </div>

            <div className="pos-credit-track" role="meter" aria-label="Credit used" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.min(100, creditUtilization)}>
              <span className="pos-credit-track-used" style={{width: `${creditTrackPercent}%`}}/>
              <span className="pos-credit-track-marker" style={{left: `${creditTrackPercent}%`}}/>
            </div>
            <div className="pos-credit-track-labels">
              <span><i className="pos-credit-dot pos-credit-dot-used"/>Outstanding <strong>{posMoney(position.outstanding)}</strong></span>
              <span><i className="pos-credit-dot pos-credit-dot-available"/>Available <strong>{posMoney(availableCredit)}</strong></span>
            </div>

            <div className="pos-credit-equation" aria-label="Credit balance calculation">
              <div><span>Approved limit</span><strong>{posMoney(creditLimit)}</strong></div>
              <span className="pos-credit-equation-symbol">−</span>
              <div><span>Outstanding balance</span><strong>{posMoney(position.outstanding)}</strong></div>
              <span className="pos-credit-equation-symbol">=</span>
              <div className="pos-credit-equation-result"><span>{overLimit > 0 ? 'Over limit' : 'Credit balance'}</span><strong>{posMoney(overLimit > 0 ? overLimit : availableCredit)}</strong></div>
            </div>
          </section>}
          <div className="pos-credit-actions">
            {!canManageCredit && <p>Only staff with customer-management permission can change credit limits.</p>}
            <button type="button" className="erp-button erp-button-primary" disabled={!canManageCredit || !onConfigureCredit} onClick={onConfigureCredit}>
              {hasCreditLimit ? 'Manage Credit Limit' : 'Set Credit Limit'}<ArrowRight size={15}/>
            </button>
          </div>
        </div>
      )}
    </dialog>,
    document.body
  );
}
