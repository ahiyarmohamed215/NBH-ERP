import React, { useEffect, useMemo } from 'react';
import { X, Printer, Edit3, Ban } from 'lucide-react';
import InvoiceDetailsSummary from './InvoiceDetailsSummary';
import InvoiceWarehouseBreakdown from './InvoiceWarehouseBreakdown';
import InvoiceTotals from './InvoiceTotals';
import MergedHeldBills from './MergedHeldBills';
import StatusBadge from './StatusBadge';
import { invoiceDocumentStatus } from '../utils/invoicePaymentDisplay';
import { documentDateTime } from '../utils/documentDateTime';
import { printInvoiceDocument } from '../utils/invoicePrint';
import '../views/InvoicePresentation.css';
import './PurchasingAppearance.css';

export default function InvoiceViewModal({
  invoice,
  onClose,
  onPrint,
  canEdit = false,
  onEdit,
  canVoid = false,
  onVoid,
  onViewHeldDetail,
  zIndex = 1600,
  style,
  className = '',
}) {
  if (!invoice) return null;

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

  const invoiceItems = useMemo(() => {
    if (Array.isArray(invoice.items) && invoice.items.length > 0) {
      return invoice.items;
    }
    return [];
  }, [invoice]);

  const handlePrint = () => {
    if (onPrint) {
      onPrint(invoice);
    } else {
      printInvoiceDocument(invoice);
    }
  };

  return (
    <div
      className={`modal-backdrop invoice-view-backdrop ${className}`.trim()}
      onClick={onClose}
      style={{ padding: '12px', zIndex: zIndex || 1600, overflowY: 'auto', ...style }}
    >
      <div
        className="glass-modal invoice-details-popup"
        role="dialog"
        aria-modal="true"
        aria-label="Invoice Details"
        style={{
          width: '100%',
          maxWidth: 'min(calc(780px + 3in), 96vw)',
          maxHeight: '90vh',
          overflowY: 'auto',
          padding: '28px',
          borderRadius: '8px',
          backgroundColor: '#ffffff',
          boxShadow: 'none',
          border: '1px solid #cbd5e1',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with Title and Close button */}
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
                <span className="invoice-popup-eyebrow">Sales Invoice</span>
                <div className="invoice-number-status">
                  <span className="invoice-letterhead-status" aria-label="Invoice status">
                    <StatusBadge status={invoiceDocumentStatus(invoice)} />
                  </span>
                  <h3>{invoice.invoiceNumber}</h3>
                </div>
                <time>{documentDateTime(invoice.createdAt || invoice.invoiceDate)}</time>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="purchase-inspection-close invoice-details-close"
                aria-label="Close invoice details"
              >
                <X size={18} />
              </button>
            </div>
            <div className="invoice-letterhead-rule" />
          </header>

          <InvoiceDetailsSummary invoice={invoice} />
        </div>

        <div className="invoice-document-actions" role="group" aria-label="Invoice actions">
          <div className="purchase-inspection-detail-actions">
            {canVoid && onVoid && invoiceDocumentStatus(invoice)!=='CANCELLED' && (
              <button
                type="button"
                className="btn btn-glass purchase-inspection-danger"
                onClick={() => onVoid(invoice)}
              >
                <Ban size={15} /> Cancel Invoice
              </button>
            )}

            {canEdit && onEdit && (
              <button
                type="button"
                className="btn btn-glass"
                onClick={() => onEdit(invoice)}
                title="Edit invoice details"
              >
                <Edit3 size={15} /> Edit
              </button>
            )}

            <button
              type="button"
              className="purchase-inspection-table-print"
              onClick={handlePrint}
              title="Print invoice"
            >
              <Printer size={15} /> Print
            </button>
          </div>
        </div>

        {/* Line Items Table */}
        <div style={{ marginBottom: '22px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <h4 style={{ margin: 0, fontSize: 'var(--erp-text-nav)', color: '#0f172a', fontWeight: 700 }}>
              INVOICED LINE ITEMS ({invoiceItems.length})
            </h4>
          </div>
          {invoice.warehouseSections?.length > 0 ? (
            <InvoiceWarehouseBreakdown invoice={invoice} onView={onViewHeldDetail} />
          ) : (
            <>
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
                {invoice.packing && (
                  <p className="onhold-directory-help">
                    Packing: Box {invoice.packing.boxes || 0} · Bag {invoice.packing.bags || 0} · P. Bag {invoice.packing.pBags || 0} · Others {invoice.packing.othersText || invoice.packing.others || '—'}
                  </p>
                )}
                {invoice.sourceHeldBills?.length > 0 ? (
                  <MergedHeldBills bills={invoice.sourceHeldBills} onView={onViewHeldDetail} />
                ) : invoice.sourceHeldNumbers?.length > 0 ? (
                  <p style={{ padding: '8px 12px', margin: 0, fontSize: 'var(--erp-text-small)', color: '#64748b' }}>
                    Merged held bills: {invoice.sourceHeldNumbers.join(', ')}
                  </p>
                ) : null}
                <div className="erp-table-frame erp-table-scroll">
                  <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--erp-text-field)' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f1f5f9', color: '#475569', textAlign: 'left', borderBottom: '1px solid #e2e8f0' }}>
                        <th className="erp-table-heading" style={{ width: '38px', textAlign: 'center' }}>#</th>
                        <th className="erp-table-heading" style={{ width: '130px' }}>SKU / CODE</th>
                        <th className="erp-table-heading">PRODUCT / DESCRIPTION</th>
                        <th className="erp-table-heading" style={{ width: '60px', textAlign: 'center' }}>QTY</th>
                        <th className="erp-table-heading" style={{ width: '110px', textAlign: 'right' }}>UNIT PRICE</th>
                        <th className="erp-table-heading" style={{ width: '120px', textAlign: 'right' }}>SUBTOTAL</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoiceItems.map((item, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td className="erp-table-cell" style={{ textAlign: 'center', color: '#94a3b8' }}>{idx + 1}</td>
                          <td className="erp-table-cell erp-table-code" style={{ fontFamily: 'monospace', fontWeight: 600, color: '#0284c7' }}>
                            {item.code || item.productSku || item.sku || '-'}
                          </td>
                          <td className="erp-table-cell" style={{ fontWeight: 600, color: '#1e293b' }}>
                            {item.name || item.productName || 'Product item'}
                          </td>
                          <td className="erp-table-cell" style={{ textAlign: 'center', fontWeight: 700, color: '#0f172a' }}>
                            {item.quantity || 1}
                          </td>
                          <td className="erp-table-cell" style={{ textAlign: 'right', fontFamily: 'monospace', color: '#475569' }}>
                            LKR {(Number(item.unitPrice) || 0).toFixed(2)}
                          </td>
                          <td className="erp-table-cell" style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#0f172a' }}>
                            LKR {(Number(item.totalPrice || (item.quantity * item.unitPrice)) || 0).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                      {!invoiceItems.length && (
                        <tr>
                          <td colSpan="6" style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>
                            No line items found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {!invoice.warehouseSections?.length && <InvoiceTotals invoice={invoice} />}
      </div>
    </div>
  );
}
