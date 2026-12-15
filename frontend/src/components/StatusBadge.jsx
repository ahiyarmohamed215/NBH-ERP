import {normalizeReturnStatus} from '../utils/salesReturnStatus';
import React from 'react';
import './StatusBadge.css';

const successStatuses = new Set(['CREATED','RESTOCKABLE','GOOD_RETURN','DEDUCTED_FROM_INVOICE','APPLIED_TO_INVOICE','DEDUCTED_IN_INVOICE','RETURNED_TO_CUSTOMER','BILLED','ADDITION','AVAILABLE','DELIVERED','ACTIVE', 'PROCESSED', 'TRANSFERRED', 'COMPLETED', 'APPROVED', 'RECEIVED', 'ORDERED', 'INFORM_TO_ORDER', 'IN_STOCK', 'PAID', 'PAID_MORE', 'OVERPAID', 'CLEARED', 'ACCEPTED', 'RESTOCKED', 'VERIFIED', 'DISPATCHED', 'STOCK_ADJUSTED','INVOICE_CREATED']);
const pendingStatuses = new Set(['ADDED_TO_INVOICE','PARTIALLY_DEDUCTED','PARTIALLY_DEDUCTED_FROM_INVOICE','PARTIALLY_APPLIED_TO_INVOICE','ADDED_TO_DELIVERY','CREDIT_AVAILABLE','POS_ONHOLD','YET_TO_PRINT','SCHEDULED','RESCHEDULED','IN_TRANSIT','ON_DELIVERY','OUT_FOR_DELIVERY','DRAFT', 'PENDING', 'PROCESSING', 'PARTIALLY_RECEIVED', 'LOW_STOCK', 'PARTIAL', 'PARTIAL_PAID', 'HELD', 'HELD_AT_POS', 'SENT_TO_WAREHOUSE']);
const inactiveStatuses = new Set(['NOT_ADDED_TO_INVOICE','NOT_DEDUCTED_IN_INVOICE','NOT_ADDED_TO_DELIVERY','NOT_DELIVERED','URGENT','DAMAGED','INVOICE_CANCELLED', 'DELETED', 'REDUCTION','INACTIVE', 'CANCELLED', 'CANCELED', 'REJECTED', 'OUT_OF_STOCK', 'VOIDED', 'BOUNCED', 'SCRAPPED', 'UNPAID', 'OVERDUE', 'EXPIRED','IN_GARAGE']);

const formatDefaultLabel = (val) => {
  if (val === 'ADDED_TO_INVOICE') return 'Added to Invoice';
  if (val === 'NOT_ADDED_TO_INVOICE') return 'Not Added to Invoice';
  if (val === 'NOT_DEDUCTED_IN_INVOICE') return 'Not Deducted in Invoice';
  if (val === 'GOOD_RETURN' || val === 'RESTOCKABLE') return 'Good Return';
  if (val === 'DEDUCTED_FROM_INVOICE' || val === 'APPLIED_TO_INVOICE' || val === 'DEDUCTED_IN_INVOICE') return 'Deducted in Invoice';
  if (val === 'PARTIALLY_DEDUCTED_FROM_INVOICE' || val === 'PARTIALLY_APPLIED_TO_INVOICE' || val === 'PARTIALLY_DEDUCTED') return 'Deducted in Invoice';
  if (val === 'RETURNED_TO_CUSTOMER') return 'Returned to Customer';
  if (val === 'ADDED_TO_DELIVERY') return 'Added to Delivery';
  if (val === 'NOT_ADDED_TO_DELIVERY') return 'Not Added to Delivery';
  if (val === 'CREDIT_AVAILABLE') return 'Credit Available';
  if (val === 'DAMAGED') return 'Damaged';
  if (val === 'REJECTED') return 'Rejected';
  if (val === 'CANCELLED' || val === 'CANCELED') return 'Cancelled';
  if (val === 'DRAFT') return 'Draft';
  if (val === 'POS_ONHOLD') return 'ON HOLD';
  if (val === 'STOCK_ADJUSTED') return 'WAREHOUSE REVIEWED';
  if (val === 'YET_TO_PRINT') return 'SENT TO WAREHOUSE';
  if (val === 'IN_TRANSIT' || val === 'OUT_FOR_DELIVERY') return 'On Delivery';
  if (val === 'PAID_MORE' || val === 'OVERPAID') return 'Overpaid';
  if (val === 'PARTIAL_PAID') return 'Partial Paid';
  return val.replaceAll('_', ' ');
};

export default function StatusBadge({ status, label, onClick, title, disabled, 'aria-label': ariaLabel }) {
  const value = normalizeReturnStatus(status || 'DRAFT');
  const tone = value === 'IN_SERVICE' ? 'service' : value === 'IN_GARAGE' ? 'garage' : value === 'ADJUSTED' || successStatuses.has(value) ? 'success' : pendingStatuses.has(value) ? 'pending' : inactiveStatuses.has(value) ? 'inactive' : 'neutral';
  const Tag = onClick ? 'button' : 'span';
  return <Tag className={`erp-status-badge erp-status-${tone}`} data-status={value} title={title} aria-label={ariaLabel}
    {...(onClick ? { type: 'button', onClick, disabled } : {})}>
    <span className="erp-status-dot" aria-hidden="true" />{label==='Partially Deducted'?'Deducted in Invoice':label || formatDefaultLabel(value)}
  </Tag>;
}
