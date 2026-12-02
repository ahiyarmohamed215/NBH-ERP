import React, { useEffect } from 'react';
import { X, Printer } from 'lucide-react';
import DeliveryLoadingSheet from './DeliveryLoadingSheet';
import StatusBadge from './StatusBadge';
import { buildDeliveryLoadingSheet, deliveryWarehouseSummary } from '../utils/deliveryLoadingSheet';
import '../views/InvoicePresentation.css';
import './PurchasingAppearance.css';

/**
 * Print-style modal preview for a delivery trip's Loading Sheet, opened from
 * the Delivery popup toolbar beside the Invoices search bar.
 */
export default function DeliveryLoadingSheetModal({
  trip,
  warehouses = [],
  onClose,
  onPrintLoadingSheet,
  zIndex = 1200,
}) {
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!trip) return null;

  const sheet = buildDeliveryLoadingSheet(trip, warehouses);
  const warehouseSummary = deliveryWarehouseSummary(trip, warehouses);

  return (
    <div
      className="modal-backdrop loading-sheet-view-backdrop"
      onClick={onClose}
      style={{ padding: '12px', zIndex, overflowY: 'auto' }}
    >
      <div
        className="glass-modal invoice-details-popup delivery-loading-sheet-popup"
        role="dialog"
        aria-modal="true"
        aria-label="Loading Sheet Popup"
        style={{
          width: '100%',
          maxWidth: 'min(calc(780px + 3in), 96vw)',
          maxHeight: '90vh',
          overflowY: 'auto',
          borderRadius: '8px',
          backgroundColor: '#ffffff',
          boxShadow: 'none',
          border: '1px solid #cbd5e1',
        }}
        onClick={(event) => event.stopPropagation()}
      >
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
                <span className="invoice-popup-eyebrow">Loading Sheet</span>
                <div className="invoice-number-status">
                  <span className="invoice-letterhead-status" aria-label="Delivery status">
                    <StatusBadge status={trip.status} label={trip.status === 'DRAFT' ? 'DRAFT' : undefined} />
                  </span>
                  <h3>{trip.deliveryNumber || '—'}</h3>
                </div>
                <time>{trip.rescheduledDate || trip.scheduledDate || '—'}</time>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="purchase-inspection-close invoice-details-close"
                aria-label="Close loading sheet"
              >
                <X size={18} />
              </button>
            </div>
            <div className="invoice-letterhead-rule" />
          </header>

          <dl className="delivery-loading-sheet-meta" aria-label="Loading sheet details">
            <div><dt>Route</dt><dd>{trip.routeName || '—'}</dd></div>
            <div><dt>Vehicle</dt><dd>{trip.vehicleNumber || '—'}</dd></div>
            <div><dt>Driver</dt><dd>{trip.driverName || '—'}</dd></div>
            <div><dt>Delivery Assistant</dt><dd>{trip.assistantStaffName || '—'}</dd></div>
            <div><dt>Scheduled Date</dt><dd>{trip.rescheduledDate || trip.scheduledDate || '—'}</dd></div>
            <div><dt>Warehouses</dt><dd>{warehouseSummary}</dd></div>
            <div><dt>Invoices</dt><dd>{sheet.totals.invoiceCount}</dd></div>
          </dl>
        </div>

        <div className="invoice-document-actions" role="group" aria-label="Loading sheet actions">
          <div className="purchase-inspection-detail-actions">
            {onPrintLoadingSheet && (
              <button
                type="button"
                className="purchase-inspection-table-print"
                aria-label="Print Loading Sheet"
                onClick={onPrintLoadingSheet}
              >
                <Printer size={15} /> Print Loading Sheet
              </button>
            )}
          </div>
        </div>

        <div className="delivery-loading-sheet-modal-body">
          <DeliveryLoadingSheet trip={trip} warehouses={warehouses} />
        </div>
      </div>
    </div>
  );
}
