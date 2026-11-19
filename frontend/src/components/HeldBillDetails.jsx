import React, { useEffect, useState, useRef } from 'react';
import { X, Ban, Edit2, Printer } from 'lucide-react';
import { useDataSync } from '../hooks/useDataSync';
import { documentDateTime } from '../utils/documentDateTime';
import { salesApi } from '../api/apiClient';
import { hasPermission } from '../utils/moduleAccess';
import { warehouseGroups, printHeldWarehouseSheets } from '../utils/heldWarehousePrint';
import { posRemarks, isCancelledBill } from '../utils/billRemarks';
import { printHeldBill } from '../utils/heldBillPrint';
import StatusBadge from './StatusBadge';
import '../views/InvoicePresentation.css';
import './PurchasingAppearance.css';
import './HeldBillDetails.css';

export default function HeldBillDetails({
  bill: initialBill,
  user,
  onClose,
  onChanged = () => {},
  onEdit,
  onCancel,
  posOnly = false,
  zIndex = 1600,
  style,
  className = '',
}) {
  if (!initialBill) return null;

  const [bill, setBill] = useState(initialBill);
  const refreshRef = useRef(null);
  useDataSync(() => refreshRef.current?.(), ['erp:sales_updated'], [initialBill.id], ['sales']);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const original = Boolean(initialBill.originalCopy);
  const groups = warehouseGroups(bill);
  const warehouseNames = [...new Set(groups.map((g) => g.name).filter(Boolean))].join(', ') || bill.warehouseName || '—';

  const canOperate =
    initialBill.canResume !== false ||
    bill.createdBy === user?.username ||
    hasPermission(user, 'SALES_EDIT') ||
    hasPermission(user, 'SALES_VIEW_ALL');

  const canPrint =
    original ||
    (canOperate && (hasPermission(user, 'SALES_CREATE') || hasPermission(user, 'SALES_EDIT')) && bill.status !== 'CANCELLED');

  const canEdit =
    !original && !posOnly && canOperate && hasPermission(user, 'SALES_EDIT') && ['SENT_TO_WAREHOUSE', 'STOCK_ADJUSTED'].includes(bill.status);

  const invoiceCreated = Boolean(bill.mergedInvoiceId) || ['MERGED', 'INVOICE_CREATED', 'INVOICE_CANCELLED'].includes(bill.status);
  const canCancel = !invoiceCreated && (hasPermission(user, 'SALES_EDIT') || hasPermission(user, 'SALES_CREATE'));

  const load = async () => {
    if (!canOperate || original) return;
    const details = await salesApi.getById(bill.id);
    const latest = details.data?.data || details.data;
    if (latest?.status) setBill((previous) => ({ ...previous, ...latest }));
  };

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (original || !canOperate) return;
    let alive = true;
    const refresh = async () => {
      try {
        const details = await salesApi.getById(initialBill.id);
        if (!alive) return;
        const latest = details.data?.data || details.data;
        if (latest?.status) setBill((previous) => ({ ...previous, ...latest }));
      } catch (e) {
        if (alive) setError(e.message || 'Unable to refresh the bill.');
      }
    };
    refreshRef.current = refresh;
    refresh();
    return () => {
      alive = false;
      refreshRef.current = null;
    };
  }, [initialBill.id, original, canOperate]);

  const run = async (action) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Unable to complete this action.');
    } finally {
      setBusy(false);
    }
  };

  const print = () => {
    if (original) {
      printHeldBill(bill);
      return;
    }
    return run(async () => {
      printHeldWarehouseSheets(bill);
      try {
        const res = await salesApi.printHeld(bill.id);
        const latest = res.data?.data || res.data;
        if (latest?.status) setBill((previous) => ({ ...previous, ...latest }));
      } catch (_) {}
      setNotice('Warehouse sheets opened for printing.');
      await load();
      onChanged();
    });
  };

  const actions = [];
  if (canEdit && onEdit) {
    actions.push({
      label: bill.status === 'STOCK_ADJUSTED' ? 'Edit Warehouse Review' : 'Review It',
      icon: Edit2,
      onClick: () => onEdit(bill),
      disabled: busy,
    });
  }
  if (!original && onCancel && canOperate && canCancel && ['YET_TO_PRINT', 'SENT_TO_WAREHOUSE', 'STOCK_ADJUSTED'].includes(bill.status)) {
    actions.push({
      label: 'Cancel Onhold Bill',
      icon: Ban,
      onClick: () => onCancel(bill),
      disabled: busy,
      tone: 'danger',
    });
  }

  const items = Array.isArray(bill.items) ? bill.items : [];
  const subtotal = items.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.unitPrice || 0), 0);
  const discountTotal = items.reduce((sum, line) => {
    const g = Number(line.quantity || 0) * Number(line.unitPrice || 0);
    const d = line.discountAmount != null ? Number(line.discountAmount) : (g * Number(line.discountRate || 0)) / 100;
    return sum + d;
  }, 0);
  const netTotal = Number(bill.netTotal ?? (subtotal - discountTotal));

  const customerName = bill.customerName || bill.customer?.name || 'Walk-in Customer';
  const customerCode = bill.customerCode || bill.customer?.customerCode || bill.customer?.code || '';
  const phone = bill.customerPhone || bill.customer?.phone || '';
  const address = bill.customerAddress || bill.customer?.address || '';

  const displayStatus = original
    ? ['CANCELLED', 'INVOICE_CANCELLED', 'VOIDED'].includes(bill.status)
      ? 'CANCELLED'
      : 'BILLED'
    : bill.status === 'MERGED'
    ? 'INVOICE_CREATED'
    : bill.status;

  const remarks = posRemarks(bill) || bill.posRemarksText || '';
  const packingText =
    !original && ['STOCK_ADJUSTED', 'MERGED', 'INVOICE_CREATED'].includes(bill.status) && bill.packing
      ? `Box ${bill.packing.boxes || 0} · Bag ${bill.packing.bags || 0} · P. Bag ${bill.packing.pBags || 0} · Others ${
          bill.packing.othersText || (bill.packing.others != null ? bill.packing.others : '—')
        }`
      : null;

  const preparedBy = [bill.createdByName || bill.createdBy, bill.createdByEmployeeCode].filter(Boolean).join(' · ') || '—';

  return (
    <div
      className={`modal-backdrop invoice-view-backdrop ${className}`.trim()}
      onClick={onClose}
      style={{ padding: '12px', zIndex: zIndex || 1600, overflowY: 'auto', ...style }}
    >
      <div
        className="glass-modal invoice-details-popup quotation-details-popup onhold-details-popup purchase-inspection onhold-inspection"
        role="dialog"
        aria-modal="true"
        aria-label={`${original ? 'POS Onhold Bill' : 'Onhold bill'} ${bill.heldNumber}`}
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
        onClick={(e) => e.stopPropagation()}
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
                <span className="invoice-popup-eyebrow">{original ? 'POS Onhold Bill' : 'Customer onhold bill'}</span>
                <div className="invoice-number-status">
                  <span className="invoice-letterhead-status" aria-label="Bill status">
                    <StatusBadge status={displayStatus} />
                  </span>
                  <h3>{bill.heldNumber}</h3>
                </div>
                <time>{documentDateTime(bill.createdAt || bill.invoiceDate)}</time>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="purchase-inspection-close invoice-details-close"
                aria-label="Close held bill"
              >
                <X size={18} />
              </button>
            </div>
            <div className="invoice-letterhead-rule" />
          </header>

          {/* 3-Section Details Summary Card (Invoice Bill style) */}
          <section
            className="invoice-details-card invoice-header-summary purchase-inspection-details-card"
            aria-label="Customer and bill details"
          >
            {/* ── Section 1: Customer Details ── */}
            <section className="invoice-header-customer" aria-label="Customer Details">
              <div className="invoice-meta-label">Customer Details</div>
              <div className="invoice-customer-identity">
                <div className="invoice-customer-heading">
                  <h4>{customerName}</h4>
                  {customerCode && <span className="invoice-customer-code">{customerCode}</span>}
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
            </section>

            {/* ── Section 2: Bill Details ── */}
            <section className="invoice-header-context" aria-label="Bill Details">
              <div className="invoice-meta-label">Bill Details</div>
              <p className="invoice-header-line">
                <span className="invoice-meta-sublabel">Prepared by</span>{' '}
                <strong>{preparedBy}</strong>
              </p>
              <p className="invoice-header-line">
                <span className="invoice-meta-sublabel">Warehouse</span>{' '}
                <strong>{warehouseNames}</strong>
              </p>
              <p className="invoice-header-line">
                <span className="invoice-meta-sublabel">Bill date</span>{' '}
                <strong>{documentDateTime(bill.createdAt || bill.invoiceDate)}</strong>
              </p>
              {packingText && (
                <p className="invoice-header-line">
                  <span className="invoice-meta-sublabel">Packing:</span>{' '}
                  <span style={{ fontSize: '11px', color: '#475569' }}>{packingText}</span>
                </p>
              )}
              {isCancelledBill(bill) && (
                <p className="invoice-header-line">
                  <span className="invoice-meta-sublabel" style={{ color: '#ef4444' }}>Cancellation:</span>{' '}
                  <strong style={{ color: '#b91c1c' }}>{bill.cancellationReason || 'Cancelled'}</strong>
                </p>
              )}
            </section>

            {/* ── Section 3: Bill Value ── */}
            <section className="invoice-header-payment" aria-label="Bill Value">
              <div className="invoice-meta-label">Bill Value</div>
              <div className="invoice-balance-card">
                <div className="invoice-balance-heading">
                  <span className="invoice-balance-caption">{original ? 'Original Bill Total' : 'Net Bill Total'}</span>
                </div>
                <strong className="invoice-balance-amount">LKR {netTotal.toFixed(2)}</strong>
              </div>
              <div className="invoice-payment-breakdown">
                <div className="invoice-payment-line">
                  <span className="invoice-meta-sublabel">Subtotal</span>
                  <strong>LKR {subtotal.toFixed(2)}</strong>
                </div>
                {discountTotal > 0 && (
                  <div className="invoice-payment-line">
                    <span className="invoice-meta-sublabel">Discount</span>
                    <strong style={{ color: '#e11d48' }}>- LKR {discountTotal.toFixed(2)}</strong>
                  </div>
                )}
              </div>
            </section>
          </section>

          {/* Remarks in Header */}
          {remarks && (
            <aside className="invoice-document-notes" aria-label="Bill remarks">
              <span>Remarks:</span>
              <p>{remarks}</p>
            </aside>
          )}
        </div>

        {/* Action Buttons Bar */}
        <div className="invoice-document-actions" role="group" aria-label="Held bill actions">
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
            {actions.map((act) => (
              <button
                key={act.label}
                type="button"
                className={`btn btn-glass ${act.tone === 'danger' ? 'purchase-inspection-danger' : ''}`}
                onClick={act.onClick}
                disabled={act.disabled}
                style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                <act.icon size={15} /> {act.label}
              </button>
            ))}

            <button
              type="button"
              className="purchase-inspection-table-print"
              disabled={busy || !canPrint}
              aria-label={original ? 'Print held bill' : 'Print warehouse sheets'}
              onClick={print}
              style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              <Printer size={15} /> Print
            </button>
          </div>
        </div>

        {/* Status / Error Notices */}
        {error && (
          <p role="alert" className="onhold-message onhold-error" style={{ margin: '0 24px 8px' }}>
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="onhold-message" style={{ margin: '0 24px 8px', color: '#0369a1' }}>
            {notice}
          </p>
        )}

        {/* Line Items Table */}
        <div style={{ marginBottom: '20px' }}>
          <div className="onhold-line-items-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
            <h4 style={{ margin: 0, fontSize: 'var(--erp-text-nav)', color: '#0f172a', fontWeight: 700 }}>
              ONHOLD LINE ITEMS ({items.length})
            </h4>
          </div>

          <div className="purchase-inspection-table erp-table-frame erp-table-scroll">
            <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--erp-text-field)' }}>
              <thead>
                <tr style={{ backgroundColor: '#f1f5f9', color: '#475569', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                  <th className="erp-table-heading" style={{ width: '38px', textAlign: 'center' }}>#</th>
                  <th className="erp-table-heading" style={{ width: '130px' }}>SKU / CODE</th>
                  <th className="erp-table-heading">PRODUCT / DESCRIPTION</th>
                  <th className="erp-table-heading" style={{ width: original ? '85px' : '60px', textAlign: 'center' }}>{original ? 'Selling qty' : 'QTY'}</th>
                  <th className="erp-table-heading" style={{ width: '110px', textAlign: 'right' }}>UNIT PRICE</th>
                  <th className="erp-table-heading" style={{ width: '110px', textAlign: 'right' }}>SUBTOTAL</th>
                  <th className="erp-table-heading" style={{ width: '70px', textAlign: 'center' }}>DISC %</th>
                  <th className="erp-table-heading" style={{ width: '90px', textAlign: 'right' }}>DISCOUNT</th>
                  <th className="erp-table-heading" style={{ width: '110px', textAlign: 'right' }}>LINE TOTAL</th>
                </tr>
              </thead>
              <tbody>
                {items.map((line, idx) => {
                  const qty = Number(line.quantity || 0);
                  const unitPrice = Number(line.unitPrice || 0);
                  const gross = Math.round(qty * unitPrice * 100) / 100;
                  const rate = Number(line.discountRate || 0);
                  const discount = line.discountAmount != null ? Number(line.discountAmount) : Math.round(gross * rate) / 100;
                  const effectiveRate = rate || (gross > 0 ? (discount / gross) * 100 : 0);
                  const lineTotal = line.totalPrice != null ? Number(line.totalPrice) : gross - discount;

                  return (
                    <tr
                      key={line.id || idx}
                      style={{
                        backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                        borderBottom: '1px solid #f1f5f9',
                      }}
                    >
                      <td className="erp-table-cell" style={{ textAlign: 'center', color: '#64748b' }}>{idx + 1}</td>
                      <td className="erp-table-cell" style={{ fontFamily: 'monospace', fontSize: '11px', color: '#64748b' }}>
                        {line.productSku || '—'}
                      </td>
                      <td className="erp-table-cell" style={{ fontWeight: 600, color: '#0f172a' }}>
                        {line.productName || '—'}
                      </td>
                      <td className="erp-table-cell" style={{ textAlign: 'center', fontWeight: 600 }}>{qty}</td>
                      <td className="erp-table-cell" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        LKR {unitPrice.toFixed(2)}
                      </td>
                      <td className="erp-table-cell" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                        LKR {gross.toFixed(2)}
                      </td>
                      <td className="erp-table-cell" style={{ textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
                        {effectiveRate > 0 ? `${effectiveRate.toFixed(1)}%` : '—'}
                      </td>
                      <td className="erp-table-cell" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: discount > 0 ? '#e11d48' : 'inherit' }}>
                        {discount > 0 ? `- LKR ${discount.toFixed(2)}` : '0.00'}
                      </td>
                      <td className="erp-table-cell" style={{ textAlign: 'right', fontWeight: 700, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                        LKR {lineTotal.toFixed(2)}
                      </td>
                    </tr>
                  );
                })}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={9} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>
                      No products in this onhold bill.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Bottom Totals Summary */}
        <div className="invoice-merged-totals">
          <dl className="invoice-source-totals invoice-summary-card" aria-label="Bill totals">
            <div>
              <dt>Subtotal</dt>
              <dd>LKR {subtotal.toFixed(2)}</dd>
            </div>
            {discountTotal > 0 && (
              <div className="invoice-discount-overall">
                <dt>Discount</dt>
                <dd>- LKR {discountTotal.toFixed(2)}</dd>
              </div>
            )}
            <div className="invoice-payable-total">
              <dt>{original ? 'Original Bill Total' : 'Net Bill Total'}</dt>
              <dd>LKR {netTotal.toFixed(2)}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
