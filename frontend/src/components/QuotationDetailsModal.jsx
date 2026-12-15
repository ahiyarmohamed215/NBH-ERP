import React, { useEffect, useMemo } from 'react';
import { X, Printer, Download, Edit2, RotateCcw, Check } from 'lucide-react';
import StatusBadge from './StatusBadge';
import SalesTableEmptyState from './SalesTableEmptyState';
import { quotationApi } from '../api/apiClient';
import { documentDateTime, documentDate } from '../utils/documentDateTime';
import { printQuotationDocument } from '../utils/quotationPrint';
import { quotationWarehouseSections } from '../utils/quotationSections';
import '../views/InvoicePresentation.css';
import './PurchasingAppearance.css';
import './InvoiceWarehouseBreakdown.css';

export default function QuotationDetailsModal({
  quotation,
  onClose,
  onPrint,
  onDownloadPdf,
  downloadingPdf = false,
  onCancel,
  onEdit,
  onFinalize,
  onViewHeldDetail,
  onConvert,
  canManage = false,
  processing = false,
  zIndex = 1600,
  style,
  className = '',
}) {
  if (!quotation) return null;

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

  const items = useMemo(() => {
    if (Array.isArray(quotation.items) && quotation.items.length > 0) {
      return quotation.items;
    }
    return [];
  }, [quotation.items]);

  const subtotal = Number(quotation.subtotal ?? (quotation.totalAmount || 0));
  const discount = Number(quotation.discountAmount || 0);
  const tax = Number(quotation.taxAmount || 0);
  const total = Number(quotation.totalAmount || 0);

  const customerName = quotation.customerName || quotation.customer?.name || 'Walk-in Customer';
  const customerCode = quotation.customerCode || quotation.customer?.customerCode || quotation.customer?.code;
  const phone = quotation.customerPhone || quotation.customer?.phone;
  const email = quotation.customerEmail || quotation.customer?.email;
  const address = quotation.customerAddress || quotation.customer?.address;

  const isExpired = useMemo(() => {
    if (!quotation.validUntil) return false;
    const date = new Date(quotation.validUntil);
    return !Number.isNaN(date.getTime()) && date < new Date() && quotation.status === 'PENDING';
  }, [quotation.validUntil, quotation.status]);

  const convertedRef = quotation.convertedInvoiceNumber || (quotation.convertedInvoiceId ? `INV #${quotation.convertedInvoiceId}` : null);
  const warehouseSections = useMemo(() => quotationWarehouseSections(quotation), [quotation]);
  const warehouses = useMemo(
    () => [
      ...new Map(
        warehouseSections.map((s) => [
          String(s.warehouseId ?? s.warehouseName),
          { id: s.warehouseId, name: s.warehouseName, code: s.warehouseCode },
        ])
      ).values(),
    ],
    [warehouseSections]
  );
  const warehouseNamesText = warehouses.map((w) => w.name).filter(Boolean).join(', ');
  const sourceHeldNumbers = [
    ...new Set([
      ...(Array.isArray(quotation.sourceHeldNumbers) ? quotation.sourceHeldNumbers : []),
      ...warehouseSections.map((s) => s.billNumber),
    ].filter(Boolean)),
  ];
  const isFromHeldBills = sourceHeldNumbers.length > 0;
  const sourceTotal = warehouseSections.reduce((sum, s) => sum + Number(s.total || 0), 0);
  const sourceDiscount = warehouseSections.reduce((sum, s) => sum + Number(s.billDiscount || 0), 0);
  const overallDiscount = Math.max(0, discount - sourceDiscount);
  const money = (value) =>
    `LKR ${Number(value || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const handlePrint = () => {
    if (onPrint) {
      onPrint(quotation);
    } else {
      printQuotationDocument(quotation);
    }
  };

  const handleDownloadPdf = () => {
    if (onDownloadPdf) {
      onDownloadPdf(quotation);
    } else if (quotation.id != null) {
      quotationApi.downloadPdf(quotation.id, quotation.quotationNumber || quotation.quotationNo);
    }
  };

  return (
    <div
      className={`modal-backdrop invoice-view-backdrop ${className}`.trim()}
      onClick={onClose}
      style={{ padding: '12px', zIndex: zIndex || 1600, overflowY: 'auto', ...style }}
    >
      <div
        className="glass-modal invoice-details-popup quotation-details-popup purchase-inspection quotation-inspection"
        role="dialog"
        aria-modal="true"
        aria-label="Quotation Details"
        style={{
          width: '100%',
          maxWidth: 'min(calc(780px + 3in), 96vw)',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '28px',
          borderRadius: '8px',
          backgroundColor: '#ffffff',
          boxShadow: 'none',
          WebkitBoxShadow: 'none',
          border: '1px solid #cbd5e1',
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
                <span className="invoice-popup-eyebrow">Customer quotation</span>
                <div className="invoice-number-status">
                  <span className="invoice-letterhead-status" aria-label="Quotation status">
                    <StatusBadge status={quotation.status} />
                  </span>
                  <h3>{quotation.quotationNumber || quotation.quotationNo}</h3>
                </div>
                <time>{documentDateTime(quotation.createdAt || quotation.quotationDate || quotation.date)}</time>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="purchase-inspection-close invoice-details-close"
                aria-label="Close quotation details"
              >
                <X size={18} />
              </button>
            </div>
            <div className="invoice-letterhead-rule" />
          </header>

          {/* 3-Section Details Summary Card (Like InvoiceDetailsSummary) */}
          <section
            className="invoice-details-card invoice-header-summary purchase-inspection-details-card"
            aria-label="Customer and quotation details"
          >
            {/* ── Section 1: Customer Details ── */}
            <section className="invoice-header-customer" aria-label="Customer Details">
              <div className="invoice-meta-label">Customer Details</div>
              <div className="invoice-customer-identity">
                <div className="invoice-customer-heading">
                  <h4>{customerName}</h4>
                  {customerCode && <span className="invoice-customer-code">{customerCode}</span>}
                  <span style={{ position: 'absolute', width: '1px', height: '1px', padding: 0, margin: '-1px', overflow: 'hidden', clip: 'rect(0, 0, 0, 0)', border: 0 }}>Customer name</span>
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
              {email && (
                <p className="invoice-header-line">
                  <span className="invoice-meta-sublabel">Email:</span>{' '}
                  <a href={`mailto:${email}`}>{email}</a>
                </p>
              )}
              {quotation.customerDeliveryRouteName && (
                <p className="invoice-header-line">
                  <span className="invoice-route-tag">Route: {quotation.customerDeliveryRouteName}</span>
                </p>
              )}
            </section>

            {/* ── Section 2: Quotation Details ── */}
            <section className="invoice-header-context" aria-label="Quotation Details">
              <div className="invoice-meta-label">Quotation Details</div>
              <p className="invoice-header-line">
                <span className="invoice-meta-sublabel">Prepared by</span>{' '}
                <strong>{quotation.createdBy || quotation.createdByName || '—'}</strong>
              </p>
              <p className="invoice-header-line">
                <span className="invoice-meta-sublabel">Quotation date</span>{' '}
                <strong>{documentDate(quotation.quotationDate || quotation.date || quotation.createdAt)}</strong>
              </p>
              {warehouseNamesText && (
                <p className="invoice-header-line">
                  <span className="invoice-meta-sublabel">Warehouse</span>{' '}
                  <strong>{warehouseNamesText}</strong>
                </p>
              )}
              {quotation.validUntil && (
                <p className="invoice-header-line">
                  <span className="invoice-meta-sublabel">Valid until</span>{' '}
                  <strong style={{ color: isExpired ? '#dc2626' : '#0f172a' }}>
                    {documentDateTime(quotation.validUntil) || quotation.validUntil}
                    {isExpired && <span style={{ marginLeft: '4px', fontSize: '10px', color: '#dc2626', fontWeight: 700 }}>(Expired)</span>}
                  </strong>
                </p>
              )}
              {sourceHeldNumbers.length > 0 && (
                <div className="invoice-header-bills" aria-label="Onhold Bills">
                  <span className="invoice-meta-sublabel">Source Bills:</span>
                  {sourceHeldNumbers.map((num) => (
                    <span key={num} className="invoice-bill-pill">{num}</span>
                  ))}
                </div>
              )}
              {convertedRef && (
                <p className="invoice-header-line">
                  <span className="invoice-meta-sublabel">Commercial Invoice:</span>{' '}
                  <span className="invoice-bill-pill">{convertedRef}</span>
                </p>
              )}
              {quotation.status === 'CANCELLED' && (
                <p className="invoice-header-line">
                  <span className="invoice-meta-sublabel" style={{ color: '#ef4444' }}>Cancellation:</span>{' '}
                  <strong style={{ color: '#b91c1c' }}>
                    {(quotation.cancelReason || 'Cancelled') + (quotation.cancelledBy ? ` (by ${quotation.cancelledBy})` : '')}
                  </strong>
                </p>
              )}
            </section>

            {/* ── Section 3: Quotation Value / Status ── */}
            <section className="invoice-header-payment" aria-label="Quotation Value">
              <div className="invoice-meta-label">Quotation Value</div>
              <div className="invoice-balance-card">
                <div className="invoice-balance-heading">
                  <span className="invoice-balance-caption">Total Estimated Amount</span>
                </div>
                <strong className="invoice-balance-amount">{money(total)}</strong>
              </div>
              <div className="invoice-payment-breakdown">
                {warehouseSections.length > 0 ? (
                  <>
                    <div className="invoice-payment-line">
                      <span className="invoice-meta-sublabel">Onhold Bills ({sourceHeldNumbers.length})</span>
                      <strong>{money(sourceTotal)}</strong>
                    </div>
                    {overallDiscount > 0 && (
                      <div className="invoice-payment-line">
                        <span className="invoice-meta-sublabel">
                          Overall Discount{Number(quotation.discountPercent || 0) > 0 ? ` (${Number(quotation.discountPercent)}%)` : ''}
                        </span>
                        <strong style={{ color: '#e11d48' }}>- {money(overallDiscount)}</strong>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="invoice-payment-line">
                      <span className="invoice-meta-sublabel">Subtotal</span>
                      <strong>{money(subtotal)}</strong>
                    </div>
                    {discount > 0 && (
                      <div className="invoice-payment-line">
                        <span className="invoice-meta-sublabel">
                          Discount{Number(quotation.discountPercent || 0) > 0 ? ` (${Number(quotation.discountPercent)}%)` : ''}
                        </span>
                        <strong style={{ color: '#e11d48' }}>- {money(discount)}</strong>
                      </div>
                    )}
                    {tax > 0 && (
                      <div className="invoice-payment-line">
                        <span className="invoice-meta-sublabel">Tax</span>
                        <strong>+ {money(tax)}</strong>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          </section>

          {/* Remarks / Terms Note (Moved to Header) */}
          {(quotation.notes || quotation.terms) && (
            <aside className="invoice-document-notes" aria-label="Quotation notes">
              <span>Remarks / Terms:</span>
              <p>{[quotation.notes, quotation.terms].filter(Boolean).join('\n\n')}</p>
            </aside>
          )}
        </div>

        {/* Action Buttons Bar */}
        <div className="invoice-document-actions" role="group" aria-label="Quotation actions">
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
            {canManage && quotation.status !== 'CANCELLED' && quotation.status !== 'CONVERTED' && (
              <>
                {onCancel && (
                  <button
                    type="button"
                    className="btn btn-glass purchase-inspection-danger"
                    onClick={() => onCancel(quotation)}
                    disabled={processing}
                    title="Cancel quotation"
                    style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                  >
                    <RotateCcw size={15} /> Cancel Quotation
                  </button>
                )}

                {onEdit && (!isFromHeldBills || quotation.status === 'DRAFT') && (
                  <button
                    type="button"
                    className="btn btn-glass"
                    onClick={() => onEdit(quotation)}
                    disabled={processing}
                    title={quotation.status === 'DRAFT' ? 'Edit draft quotation' : 'Edit quotation details'}
                    style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                  >
                    <Edit2 size={15} /> {quotation.status === 'DRAFT' ? 'Edit Draft' : 'Edit Quotation'}
                  </button>
                )}

                {onFinalize && quotation.status === 'DRAFT' && (
                  <button
                    type="button"
                    className="btn btn-glass"
                    onClick={() => onFinalize(quotation)}
                    disabled={processing}
                    title="Finalize draft quotation"
                    style={{
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                      borderColor: '#7dd3fc',
                      backgroundColor: '#f0f9ff',
                      color: '#0369a1',
                    }}
                  >
                    <Check size={15} /> {processing ? 'Finalizing…' : 'Create Quotation'}
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              className="erp-button erp-button-primary"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf || quotation.id == null}
              title="Download quotation PDF to send to customer"
              style={{ whiteSpace: 'nowrap', flexShrink: 0, height: '36px', padding: '0 14px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Download size={15} /> {downloadingPdf ? 'Downloading…' : 'Download PDF'}
            </button>

            <button
              type="button"
              className="purchase-inspection-table-print"
              onClick={handlePrint}
              title="Print quotation"
              style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
            >
              <Printer size={15} /> Print
            </button>
          </div>
        </div>

        {/* Quoted Line Items — grouped by Warehouse & Onhold Bill identically to InvoiceWarehouseBreakdown */}
        <div style={{ marginBottom: '22px' }}>
          <div
            className="purchase-inspection-table-toolbar"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '8px',
            }}
          >
            <h4 style={{ margin: 0, fontSize: 'var(--erp-text-nav)', color: '#0f172a', fontWeight: 700 }}>
              QUOTED LINE ITEMS ({items.length})
            </h4>
          </div>

          {warehouseSections.length > 0 ? (
            <section className="invoice-warehouse-breakdown" aria-label="Quotation by warehouse and onhold bill">
              {warehouses.map((warehouse) => (
                <section
                  className="invoice-source-warehouse"
                  key={String(warehouse.id ?? warehouse.name)}
                  aria-label={`Warehouse ${warehouse.name}`}
                >
                  <header>
                    <h4>{warehouse.name}</h4>
                    {warehouse.code && <span>{warehouse.code}</span>}
                  </header>
                  {warehouseSections
                    .filter((s) => String(s.warehouseId ?? s.warehouseName) === String(warehouse.id ?? warehouse.name))
                    .map((section, sIdx) => {
                      const secGross = section.items.reduce(
                        (sum, it) => sum + Number(it.quantity || 0) * Number(it.unitPrice || 0),
                        0
                      );
                      const secNet = section.items.reduce(
                        (sum, it) => sum + Number(it.totalPrice ?? Number(it.quantity || 0) * Number(it.unitPrice || 0)),
                        0
                      );
                      const billDateLabel = section.createdAt
                        ? documentDateTime(section.createdAt)
                        : documentDate(section.billDate || quotation.quotationDate || quotation.date || quotation.createdAt);
                      return (
                        <article className="invoice-source-bill" key={`${section.billId ?? section.billNumber}-${sIdx}`}>
                          <div className="invoice-source-heading">
                            <div className="invoice-source-identity">
                              <h5>
                                {onViewHeldDetail && section.billId != null && Number(section.billId) > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => onViewHeldDetail({ id: section.billId, heldNumber: section.billNumber })}
                                  >
                                    {section.billNumber}
                                  </button>
                                ) : (
                                  section.billNumber
                                )}
                              </h5>
                              <span>
                                Billed Date: <time>{billDateLabel}</time>
                              </span>
                            </div>
                            <span>
                              {section.items.length} {section.items.length === 1 ? 'Product' : 'Products'}
                            </span>
                          </div>
                          <div className="erp-table-frame erp-table-scroll">
                            <table className="erp-table">
                              <thead>
                                <tr>
                                  {['Product', 'Quantity', 'Unit Price', 'Line Subtotal', 'Line Discount %', 'Line Discount', 'Line Total'].map(
                                    (label) => (
                                      <th key={label}>{label}</th>
                                    )
                                  )}
                                </tr>
                              </thead>
                              <tbody>
                                {section.items.map((item, idx) => {
                                  const qty = Number(item.quantity || 0);
                                  const unitPrice = Number(item.unitPrice || 0);
                                  const gross = qty * unitPrice;
                                  const net = Number(item.totalPrice ?? gross);
                                  return (
                                    <tr key={item.id || idx}>
                                      <td>
                                        <strong>{item.productName || 'Product'}</strong>
                                        <small>{item.productSku || ''}</small>
                                      </td>
                                      <td>{qty}</td>
                                      <td>{money(unitPrice)}</td>
                                      <td>{money(gross)}</td>
                                      <td>{Number(item.discountRate || 0)}%</td>
                                      <td>{money(Math.max(0, gross - net))}</td>
                                      <td>{money(net)}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                          <div className="invoice-bill-summary-row">
                            <dl className="invoice-source-totals">
                              <div>
                                <dt>Subtotal</dt>
                                <dd>{money(secGross)}</dd>
                              </div>
                              <div>
                                <dt>Line Discount</dt>
                                <dd>{money(Math.max(0, secGross - secNet))}</dd>
                              </div>
                              {Number(section.billDiscount) > 0 && (
                                <div>
                                  <dt>Additional Onhold Bill Discount</dt>
                                  <dd>{money(section.billDiscount)}</dd>
                                </div>
                              )}
                              {Number(section.taxAmount) > 0 && (
                                <div>
                                  <dt>Tax</dt>
                                  <dd>{money(section.taxAmount)}</dd>
                                </div>
                              )}
                              <div>
                                <dt>Net Onhold Bill Total</dt>
                                <dd>{money(section.total ?? secNet)}</dd>
                              </div>
                            </dl>
                          </div>
                        </article>
                      );
                    })}
                </section>
              ))}
            </section>
          ) : (
            <div className="purchase-inspection-table" style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
            <div className="erp-table-frame erp-table-scroll">
              <table
                className={`erp-table ${!items.length ? 'sales-table-is-empty' : ''}`}
                style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--erp-text-field)' }}
              >
                <thead>
                  <tr style={{ backgroundColor: '#f1f5f9', color: '#475569', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                    <th className="erp-table-heading" style={{ width: '38px', textAlign: 'center' }}>#</th>
                    <th className="erp-table-heading">PRODUCT</th>
                    <th className="erp-table-heading" style={{ width: '80px', textAlign: 'center' }}>QUANTITY</th>
                    <th className="erp-table-heading" style={{ width: '110px', textAlign: 'right' }}>UNIT PRICE</th>
                    <th className="erp-table-heading" style={{ width: '120px', textAlign: 'right' }}>LINE SUBTOTAL</th>
                    <th className="erp-table-heading" style={{ width: '130px', textAlign: 'right' }}>LINE DISCOUNT %</th>
                    <th className="erp-table-heading" style={{ width: '120px', textAlign: 'right' }}>LINE TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => {
                    const qty = Number(item.quantity ?? 0);
                    const unitPrice = Number(item.unitPrice ?? 0);
                    const lineSubtotal = qty * unitPrice;
                    const itemDiscount = Number(item.discountAmount || 0);
                    const itemDiscountRate = Number(item.discountRate || 0);
                    const discPercent = itemDiscountRate > 0
                      ? itemDiscountRate
                      : (lineSubtotal > 0 && itemDiscount > 0 ? Number(((itemDiscount / lineSubtotal) * 100).toFixed(1)) : 0);
                    const lineTotal = Number(item.totalPrice ?? (lineSubtotal - itemDiscount));

                    return (
                      <tr key={item.id || idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td className="erp-table-cell" style={{ textAlign: 'center', color: '#94a3b8' }}>{idx + 1}</td>
                        <td className="erp-table-cell" style={{ minWidth: '180px' }}>
                          <div style={{ fontWeight: 600, color: '#0f172a', lineHeight: 1.25 }}>
                            {item.productName || item.tradeName || 'Product item'}
                          </div>
                          <div
                            className="erp-table-code"
                            style={{
                              fontFamily: 'monospace',
                              fontSize: '11px',
                              color: '#0284c7',
                              fontWeight: 600,
                              marginTop: '2px',
                            }}
                          >
                            {[item.productSku || item.productCode || item.sku || '-', item.sourceHeldNumber, item.warehouseName].filter(Boolean).join(' · ')}
                          </div>
                        </td>
                        <td className="erp-table-cell" style={{ textAlign: 'center', fontWeight: 700, color: '#0f172a' }}>
                          {qty}
                        </td>
                        <td className="erp-table-cell" style={{ textAlign: 'right', fontFamily: 'monospace', color: '#475569' }}>
                          LKR {unitPrice.toFixed(2)}
                        </td>
                        <td className="erp-table-cell" style={{ textAlign: 'right', fontFamily: 'monospace', color: '#475569' }}>
                          LKR {lineSubtotal.toFixed(2)}
                        </td>
                        <td
                          className="erp-table-cell"
                          style={{
                            textAlign: 'right',
                            fontFamily: 'monospace',
                            color: discPercent > 0 || itemDiscount > 0 ? '#e11d48' : '#94a3b8',
                            fontWeight: discPercent > 0 || itemDiscount > 0 ? 600 : 400,
                          }}
                        >
                          <div>{discPercent > 0 ? `${discPercent}%` : '0%'}</div>
                          {itemDiscount > 0 && (
                            <div style={{ fontSize: '11px', color: '#e11d48', fontWeight: 500 }}>
                              - LKR {itemDiscount.toFixed(2)}
                            </div>
                          )}
                        </td>
                        <td className="erp-table-cell" style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#0f172a' }}>
                          LKR {lineTotal.toFixed(2)}
                        </td>
                      </tr>
                    );
                  })}
                  {!items.length && (
                    <SalesTableEmptyState
                      colSpan={7}
                      title="No Items in this Quotation"
                      description="This quotation currently has no product line items added."
                    />
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}
        </div>

        {/* Bottom Totals Summary (Matching InvoiceTotals style) */}
        <div className="invoice-merged-totals">
          <dl className="invoice-source-totals invoice-summary-card" aria-label="Quotation totals">
            {warehouseSections.length > 0 ? (
              <>
                <div>
                  <dt>Onhold Bills Total</dt>
                  <dd>{money(sourceTotal)}</dd>
                </div>
                {overallDiscount > 0 && (
                  <div className="invoice-discount-overall">
                    <dt>
                      Overall Discount{Number(quotation.discountPercent || 0) > 0 ? ` (${Number(quotation.discountPercent)}%)` : ''}
                    </dt>
                    <dd>- {money(overallDiscount)}</dd>
                  </div>
                )}
              </>
            ) : (
              <>
                <div>
                  <dt>Subtotal</dt>
                  <dd>{money(subtotal)}</dd>
                </div>
                {discount > 0 && (
                  <div className="invoice-discount-overall">
                    <dt>Discount{Number(quotation.discountPercent || 0) > 0 ? ` (${Number(quotation.discountPercent)}%)` : ''}</dt>
                    <dd>- {money(discount)}</dd>
                  </div>
                )}
                {tax > 0 && (
                  <div>
                    <dt>Tax</dt>
                    <dd>+ {money(tax)}</dd>
                  </div>
                )}
              </>
            )}
            <div className="invoice-payable-total">
              <dt>Total Quotation Amount</dt>
              <dd>{money(total)}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}
