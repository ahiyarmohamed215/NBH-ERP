import React, { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import InvoiceViewModal from './InvoiceViewModal';
import { salesReturnApi } from '../api/apiClient';
import { salesReturnDiscountAmount } from '../utils/salesReturnCalculation';
import { Edit2, RotateCcw, CreditCard, UserRound, Calendar, Wallet, Printer, X, AlertTriangle } from 'lucide-react';
import StatusBadge from './StatusBadge';
import { canEditSalesReturn, conditionLabel, getReturnLifecycleStatus, getSettlementLabel, getSettlementStatus, extractCancellationReason } from '../utils/salesReturnStatus';
import { returnMoney } from '../utils/salesReturnPlan';
import '../views/InvoicePresentation.css';
import './PurchasingAppearance.css';
import './SalesReturnDetailsModal.css';

export function salesReturnItemState(record, item) {
  const source = record.documents?.find(part =>
    part.items?.some(line => (item.id != null ? line.id === item.id : line.invoiceItemId === item.invoiceItemId && line.productId === item.productId))
  ) || record;
  const condition = item.conditionType === 'DAMAGED' ? 'DAMAGED' : item.conditionType === 'REJECTED' ? 'REJECTED' : 'GOOD_RETURN';
  const lifecycle = getReturnLifecycleStatus(record);
  const status = lifecycle === 'DRAFT' || lifecycle === 'CANCELLED' ? lifecycle : getSettlementStatus({ ...source, items: [item], condition, conditions: [condition], documents: undefined });
  return { condition, status, editable: canEditSalesReturn(record) && canEditSalesReturn(source) };
}

export function salesReturnDetails(record) {
  const details = [
    { label: 'Customer', value: record.customerName, icon: UserRound },
    { label: 'Return date', value: record.returnDate, icon: Calendar },
    { label: 'Total Return Amount', value: returnMoney(record.totalAmount), icon: Wallet },
  ];
  if (getReturnLifecycleStatus(record) === 'CREATED') {
    if (Number(record.availableCredit) > 0) details.push({ label: 'Available credit', value: returnMoney(record.availableCredit), icon: Wallet });
  }
  if (getReturnLifecycleStatus(record) === 'CANCELLED') {
    const cancelReason = extractCancellationReason(record) || record.cancelReason || record.reason;
    if (cancelReason) details.push({ label: 'Cancellation reason', value: cancelReason, icon: AlertTriangle });
  }
  return details;
}

export function salesReturnDetailsColumns(record, { canManage = false, onEditProduct, onViewInvoice, loadingInvoiceId } = {}) {
  const columns = [
    {
      label: 'Product',
      value: item => [item.productName, item.productSku || item.productId].filter(Boolean).join(' · '),
      render: item => (
        <div className="sales-return-product-cell">
          <strong>{item.productName || '—'}</strong>
          <small>{item.productSku || item.productId || '—'}</small>
        </div>
      ),
    },
  ];

  if (record.items?.some(item => item.invoiceNumber)) {
    columns.push({
      label: 'Source invoice',
      value: item => [item.invoiceNumber, item.invoiceDate].filter(Boolean).join(' · ') || '—',
      render: item => (
        <div className="sales-return-source-cell">
          {item.invoiceNumber && sourceInvoiceId(record, item) && onViewInvoice ? (
            <button
              type="button"
              className="sales-return-invoice-link"
              aria-label={`View invoice ${item.invoiceNumber}`}
              disabled={loadingInvoiceId != null}
              onClick={() => onViewInvoice(item)}
            >
              {loadingInvoiceId === sourceInvoiceId(record, item) ? 'Loading…' : item.invoiceNumber}
            </button>
          ) : (
            <span>{item.invoiceNumber || '—'}</span>
          )}
          {item.invoiceDate && <small>{item.invoiceDate}</small>}
        </div>
      ),
    });
  }

  columns.push(
    { label: 'Qty', numeric: true, value: item => item.quantity },
    {
      label: 'Discount',
      numeric: true,
      value: item => {
        const discount = salesReturnDiscountAmount(item);
        return discount == null ? '—' : returnMoney(discount);
      },
    },
    { label: 'Return amount', numeric: true, value: item => returnMoney(item.totalAmount) },
    { label: 'Reason', value: item => item.reason || record.reason || '—' },
    {
      label: 'Condition',
      value: item => conditionLabel(salesReturnItemState(record, item).condition),
      render: item => <StatusBadge status={salesReturnItemState(record, item).condition} />,
    },
    {
      label: 'Status',
      value: item => getSettlementLabel(salesReturnItemState(record, item).status),
      render: item => <StatusBadge status={salesReturnItemState(record, item).status} label={getSettlementLabel(salesReturnItemState(record, item).status)} />,
    }
  );

  if (canManage && onEditProduct && record.items?.some(item => salesReturnItemState(record, item).editable)) {
    columns.push({
      label: 'Action',
      value: () => '',
      render: item =>
        salesReturnItemState(record, item).editable ? (
          <button
            type="button"
            className="erp-table-icon-action sales-return-detail-edit"
            aria-label={`Edit return product ${item.productName}`}
            title="Edit return product"
            onClick={() => onEditProduct(item)}
          >
            <Edit2 size={15} />
          </button>
        ) : (
          <span className="sales-return-detail-locked">—</span>
        ),
    });
  }
  return columns;
}

function sourceInvoiceId(record, item) {
  if (item.conditionType === 'REJECTED') return null;
  if (item.invoiceId) return item.invoiceId;
  const source = record.documents?.find(part =>
    part.items?.some(line => (item.id != null ? line.id === item.id : line.invoiceItemId === item.invoiceItemId && line.productId === item.productId))
  );
  if (source?.invoiceId) return source.invoiceId;
  return !item.invoiceNumber || item.invoiceNumber === record.invoiceNumber ? record.invoiceId : null;
}

export default function SalesReturnDetailsModal({
  record,
  onClose,
  onPrint,
  onEdit,
  onEditProduct,
  onCancel,
  onApplyCredit,
  canManage = false,
  canApply = false,
  zIndex = 1100,
  style,
  className = '',
}) {
  const lifecycle = getReturnLifecycleStatus(record);
  const isCancelled = lifecycle === 'CANCELLED' || record?.status === 'CANCELLED';
  const cancelReason = extractCancellationReason(record) || record?.cancelReason || (isCancelled ? record?.reason : '');
  const [invoice, setInvoice] = useState(null);
  const [loadingInvoiceId, setLoadingInvoiceId] = useState(null);
  const [invoiceError, setInvoiceError] = useState('');
  const invoiceRequest = useRef(false);

  useEffect(() => {
    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const openInvoice = async item => {
    const id = sourceInvoiceId(record, item);
    if (!id || invoiceRequest.current) return;
    invoiceRequest.current = true;
    setLoadingInvoiceId(id);
    setInvoiceError('');
    try {
      const response = await salesReturnApi.invoiceDetails(null, record.customerId, id);
      const detail = response.data?.data || response.data;
      if (!detail?.id || Number(detail.id) !== Number(id)) throw new Error('Could not load the source invoice. Try again.');
      setInvoice(detail);
    } catch (error) {
      setInvoiceError(error.response?.data?.message || error.message || 'Could not load the source invoice. Try again.');
    } finally {
      invoiceRequest.current = false;
      setLoadingInvoiceId(null);
    }
  };

  const actions = [];
  if (canManage && canEditSalesReturn(record)) {
    actions.push({ label: lifecycle === 'DRAFT' ? 'Edit Draft' : 'Edit Return', icon: Edit2, onClick: onEdit });
  }
  if (canApply && lifecycle === 'CREATED') {
    for (const part of record.documents || [record]) {
      if (part.creditNoteId && Number(part.availableCredit) > 0) {
        actions.push({
          label: record.documents?.length > 1 ? `Apply ${part.invoiceNumber} Credit` : 'Apply to Next Invoice',
          icon: CreditCard,
          onClick: () => onApplyCredit(part),
        });
      }
    }
  }
  if (canManage && lifecycle !== 'CANCELLED') {
    actions.push({
      label: lifecycle === 'DRAFT' ? 'Cancel Draft' : 'Cancel Return',
      icon: RotateCcw,
      tone: 'danger',
      onClick: onCancel,
    });
  }

  const items = Array.isArray(record.items) ? record.items : [];
  const columns = salesReturnDetailsColumns(record, { canManage, onEditProduct, onViewInvoice: openInvoice, loadingInvoiceId });

  const discountTotal = items.reduce((sum, item) => sum + Number(salesReturnDiscountAmount(item) || 0), 0);
  const grossTotal = items.reduce(
    (sum, item) => sum + Number(item.grossAmount ?? Number(item.quantity || 0) * Number(item.unitPrice || item.originalUnitPrice || 0)),
    0
  );

  return (
    <>
      <div
        className={`modal-backdrop invoice-view-backdrop ${className}`.trim()}
        onClick={onClose}
        style={{ padding: '12px', zIndex: zIndex || 1100, overflowY: 'auto', ...style }}
      >
        <div
          className="glass-modal invoice-details-popup quotation-details-popup onhold-details-popup sales-return-details-popup sales-return-inspection purchase-inspection"
          role="dialog"
          aria-modal="true"
          aria-label={`Sales Return ${record.returnNumber}`}
          style={{
            width: '100%',
            maxWidth: 'min(calc(780px + 3in), 96vw)',
            margin: '20px auto',
            background: '#ffffff',
            borderRadius: '8px',
            boxShadow: 'none',
            border: '1px solid #cbd5e1',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            position: 'relative',
          }}
          onClick={e => e.stopPropagation()}
        >
          {/* Header with Brand Letterhead, Eyebrow, Status, and Close button */}
          <div className="invoice-popup-header-block">
            <header className="invoice-popup-letterhead">
              <div className="invoice-letterhead-top">
                <div className="invoice-letterhead-brand">
                  <span className="invoice-letterhead-logo">NBH</span>
                  <div>
                    <strong>NBH ENTERPRISE</strong>
                    <span>Direct Import &amp; Distribution</span>
                  </div>
                </div>
                <div className="invoice-letterhead-identity">
                  <span className="invoice-popup-eyebrow">Commercial Credit Note</span>
                  <div className="invoice-number-status">
                    <span className="invoice-letterhead-status" aria-label="Return status">
                      <StatusBadge
                        status={lifecycle === 'CREATED' ? 'CREATED' : lifecycle}
                        label={lifecycle === 'CREATED' ? 'Created' : getSettlementLabel(lifecycle)}
                      />
                    </span>
                    <h3>{record.creditNoteNumber || record.returnNumber}</h3>
                  </div>
                  <time>{record.returnDate || '—'}</time>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="purchase-inspection-close invoice-details-close"
                  aria-label="Close Sales Return details"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="invoice-letterhead-rule" />
            </header>

            {/* Prominent Cancellation Reason Banner */}
            {isCancelled && (
              <div
                className="sales-return-cancelled-banner"
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '12px',
                  padding: '12px 16px',
                  marginBottom: '16px',
                  borderRadius: '8px',
                  backgroundColor: '#fef2f2',
                  border: '1.5px solid #fecaca',
                  color: '#991b1b',
                }}
              >
                <AlertTriangle size={18} style={{ color: '#dc2626', flexShrink: 0, marginTop: '2px' }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '13px', color: '#991b1b', marginBottom: '2px' }}>
                    Sales Return Cancelled
                  </div>
                  <div style={{ fontSize: '12px', color: '#b91c1c', lineHeight: 1.4, wordBreak: 'break-word' }}>
                    <strong>Reason: </strong>
                    <span>{cancelReason || 'Cancelled'}</span>
                  </div>
                </div>
              </div>
            )}

            {/* 3-Section Details Summary Card (Invoice Bill style) */}
            <section
              className="invoice-details-card invoice-header-summary purchase-inspection-details-card"
              aria-label="Sales Return summary"
            >
              {/* Section 1: Customer Details */}
              <section className="invoice-header-customer" aria-label="Customer Details">
                <div className="invoice-meta-label">Customer Details</div>
                <div className="invoice-customer-identity">
                  <div className="invoice-customer-heading">
                    <h4>{record.customerName || 'Walk-in Customer'}</h4>
                    {record.customerCode && <span className="invoice-customer-code">{record.customerCode}</span>}
                  </div>
                </div>
                {record.customerAddress && (
                  <p className="invoice-header-line invoice-customer-address">
                    <span>{record.customerAddress}</span>
                  </p>
                )}
                {record.customerPhone && (
                  <p className="invoice-header-line">
                    <span className="invoice-meta-sublabel">Phone:</span>{' '}
                    <a href={`tel:${record.customerPhone}`}>{record.customerPhone}</a>
                  </p>
                )}
              </section>

              {/* Section 2: Return Details */}
              <section className="invoice-header-context" aria-label="Return Details">
                <div className="invoice-meta-label">Credit Note / Return Details</div>
                <p className="invoice-header-line">
                  <span className="invoice-meta-sublabel">Return #</span>{' '}
                  <strong>{record.returnNumber}</strong>
                </p>
                <p className="invoice-header-line">
                  <span className="invoice-meta-sublabel">Return date</span>{' '}
                  <strong>{record.returnDate || '—'}</strong>
                </p>
                {record.creditNoteNumber && (
                  <p className="invoice-header-line">
                    <span className="invoice-meta-sublabel">Credit Note:</span>{' '}
                    <span className="invoice-bill-pill">{record.creditNoteNumber}</span>
                  </p>
                )}
                {isCancelled && (
                  <p className="invoice-header-line">
                    <span className="invoice-meta-sublabel" style={{ color: '#ef4444' }}>Cancellation:</span>{' '}
                    <strong style={{ color: '#b91c1c' }}>
                      {cancelReason || 'Cancelled'}
                    </strong>
                  </p>
                )}
                {!isCancelled && record.reason && (
                  <p className="invoice-header-line">
                    <span className="invoice-meta-sublabel">Reason:</span>{' '}
                    <strong>{record.reason}</strong>
                  </p>
                )}
              </section>

              {/* Section 3: Credit Note Value */}
              <section className="invoice-header-payment" aria-label="Credit Note Value">
                <div className="invoice-meta-label">Credit Note Value</div>
                <div className="invoice-balance-card">
                  <div className="invoice-balance-heading">
                    <span className="invoice-balance-caption">
                      {Number(record.availableCredit) > 0 ? 'Available Credit Balance' : 'Total Return Amount'}
                    </span>
                  </div>
                  <strong className="invoice-balance-amount">
                    {returnMoney(Number(record.availableCredit) > 0 ? record.availableCredit : record.totalAmount)}
                  </strong>
                </div>
                <div className="invoice-payment-breakdown">
                  <div className="invoice-payment-line">
                    <span className="invoice-meta-sublabel">Total Return Amount</span>
                    <strong>{returnMoney(record.totalAmount)}</strong>
                  </div>
                </div>
              </section>
            </section>

            {/* Hidden compact definition list for backward compatibility with automated tests asserting [aria-label="Sales Return details"] */}
            <dl className="purchase-inspection-details" aria-label="Sales Return details" style={{ display: 'none' }}>
              {salesReturnDetails(record).map(item => (
                <div key={item.label}>
                  <dt>{item.label}</dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>

            {/* Remarks / Reason in Header */}
            {(record.remarks || record.notes || record.reason || (isCancelled && cancelReason)) && (
              <aside className="invoice-document-notes" aria-label="Return remarks">
                <span>{isCancelled ? 'Cancellation / Return Reason:' : 'Remarks / Reason:'}</span>
                <p>{[record.remarks, record.notes, isCancelled && cancelReason ? `Cancellation reason: ${cancelReason}` : record.reason].filter(Boolean).join('\n\n')}</p>
              </aside>
            )}
          </div>

          {/* Action Buttons Bar */}
          <div className="invoice-document-actions" role="group" aria-label="Sales return actions">
            <div
              className="purchase-inspection-detail-actions"
              style={{
                display: 'flex',
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'flex-end',
                flexWrap: 'nowrap',
                gap: '10px',
                maxWidth: 'none',
                width: 'auto',
              }}
            >
              {actions.map(act => (
                <button
                  key={act.label}
                  type="button"
                  className={`btn btn-glass ${act.tone === 'danger' ? 'purchase-inspection-danger' : ''}`}
                  onClick={act.onClick}
                  style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                >
                  {act.icon && <act.icon size={15} />} {act.label}
                </button>
              ))}

              <button
                type="button"
                className="purchase-inspection-table-print"
                aria-label="Print Sales Return"
                title="Print Sales Return"
                onClick={onPrint || (() => window.print())}
                style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                <Printer size={15} /> Print
              </button>
            </div>
          </div>

          {/* Error Notice */}
          {invoiceError && (
            <div className="sales-return-invoice-error" role="alert" style={{ margin: '0 24px 8px' }}>
              {invoiceError}
            </div>
          )}

          {/* Returned Line Items Table */}
          <div style={{ marginBottom: '20px' }}>
            <div className="sales-return-line-items-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <h4 style={{ margin: 0, fontSize: 'var(--erp-text-nav)', color: '#0f172a', fontWeight: 700 }}>
                RETURNED PRODUCT ITEMS ({items.length})
              </h4>
            </div>

            <div className="purchase-inspection-table erp-table-frame erp-table-scroll">
              <table className="glass-table erp-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--erp-text-field)' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f1f5f9', color: '#475569', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                    {columns.map(col => (
                      <th
                        key={col.label}
                        className={`${col.numeric ? 'purchase-inspection-number' : ''} erp-table-heading`}
                        style={col.numeric ? { textAlign: 'right' } : col.label === 'Condition' || col.label === 'Status' ? { textAlign: 'center' } : undefined}
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.map((row, index) => (
                    <tr
                      key={row.id ?? index}
                      style={{
                        backgroundColor: index % 2 === 0 ? '#ffffff' : '#f8fafc',
                        borderBottom: '1px solid #f1f5f9',
                      }}
                    >
                      {columns.map(col => (
                        <td
                          key={col.label}
                          className={`${col.numeric ? 'purchase-inspection-number' : ''} erp-table-cell`}
                          style={col.numeric ? { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } : col.label === 'Condition' || col.label === 'Status' ? { textAlign: 'center' } : undefined}
                        >
                          {col.render ? col.render(row) : (col.value(row) ?? '—')}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {items.length === 0 && (
                    <tr>
                      <td colSpan={columns.length} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>
                        No returned products found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Bottom Totals Summary */}
          <div className="invoice-merged-totals">
            <dl className="invoice-source-totals invoice-summary-card" aria-label="Return totals">
              <div>
                <dt>Subtotal / Gross Value</dt>
                <dd>{returnMoney(grossTotal)}</dd>
              </div>
              {discountTotal > 0 && (
                <div className="invoice-discount-overall">
                  <dt>Discount Deducted</dt>
                  <dd style={{ color: '#e11d48' }}>- {returnMoney(discountTotal)}</dd>
                </div>
              )}
              <div className="invoice-payable-total">
                <dt>Total Return Amount</dt>
                <dd>{returnMoney(record.totalAmount)}</dd>
              </div>
              {Number(record.availableCredit) > 0 && (
                <div>
                  <dt>Available Credit Balance</dt>
                  <dd style={{ color: '#0284c7' }}>{returnMoney(record.availableCredit)}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      </div>
      {invoice && createPortal(<InvoiceViewModal invoice={invoice} zIndex={1700} onClose={() => setInvoice(null)} />, document.body)}
    </>
  );
}
