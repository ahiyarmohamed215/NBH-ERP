import React from 'react';
import { Edit2, RotateCcw, CheckCircle, Calendar, MessageSquare } from 'lucide-react';
import PurchaseInspectionModal from './PurchaseInspectionModal';
import { adjustmentStatus, adjustmentQuantity, printStockAdjustment } from '../utils/stockAdjustmentPresentation';
import './PurchaseInspectionModal.css';

export default function AdjustmentDetailsModal({ record, onClose, onEdit, onCancel, onAdjust, busy, canManage }) {
  const status = adjustmentStatus(record);
  const signedQuantity = adjustmentQuantity(record);
  const items = record.items && record.items.length > 0 ? record.items : [record];

  const actions = [];
  if (canManage && status !== 'CANCELLED' && !record.sourceHeldBillId) {
    if (onEdit) actions.push({ label: 'Edit Adjustment', icon: Edit2, onClick: onEdit, disabled: busy });
    if (status === 'DRAFT' && onAdjust) {
      actions.push({ label: 'Adjust stock', icon: CheckCircle, onClick: onAdjust, disabled: busy, tone: 'success' });
    }
    if (onCancel) {
      actions.push({ label: 'Cancel adjustment', icon: RotateCcw, onClick: onCancel, disabled: busy, tone: 'danger' });
    }
  }

  return (
    <PurchaseInspectionModal
      type="Adjustment"
      ariaLabel="Stock adjustment details"
      closeAriaLabel="Close stock adjustment details"
      number={record.recordNo || (record.id ? `ADJ-${record.id}` : '—')}
      status={status}
      rows={items}
      detailActions={actions}
      onPrint={() => printStockAdjustment(record)}
      onClose={onClose}
      tableToolbar
      tablePrint={true}
      tableSearchPlaceholder="Search product code, name, warehouse or reason..."
      actionsPosition="bottom"
      detailsPosition="header"
      showHeaderClose
      closeLabel="Close"
      details={[
        { label: 'Quantity adjusted', value: signedQuantity },
        { label: 'Adjustment type', value: record.type || (Number(record.quantity || 0) >= 0 ? 'Addition' : 'Reduction') },
        { label: 'Date', value: record.date || '—', icon: Calendar },
        { label: 'Source document', value: record.sourceHeldBillNumber ? `Onhold Bill ${record.sourceHeldBillNumber}` : record.sourceGrnNumber || '—' },
        ...(status === 'CANCELLED' ? [{
          label: 'Cancellation reason',
          value: record.cancelReason || record.cancellationReason || (record.reason?.startsWith('Cancellation: ') ? record.reason.slice(14) : null) || '—',
          wide: true,
          icon: MessageSquare,
        }] : []),
        ...(record.remarks ? [{ label: 'Remarks', value: record.remarks, wide: true, icon: MessageSquare }] : []),
      ]}
      columns={[
        {
          label: 'Product',
          value: (item) => {
            const name = item.productName || '—';
            const code = item.productCode || item.sku || item.productSku || '';
            return code ? `${name} (${code})` : name;
          },
          render: (item) => (
            <div>
              <div style={{ fontWeight: 600, color: '#0f172a', lineHeight: 1.25 }}>
                {item.productName || '—'}
              </div>
              {(item.productCode || item.sku || item.productSku) && (
                <div
                  className="grn-product-code"
                  style={{
                    fontFamily: 'monospace',
                    fontWeight: 700,
                    fontSize: 'var(--erp-text-caption, 11px)',
                    color: '#0284c7',
                    marginTop: '2px',
                    lineHeight: 1.2,
                  }}
                >
                  {item.productCode || item.sku || item.productSku}
                </div>
              )}
            </div>
          ),
        },
        { label: 'Warehouse', value: (item) => item.warehouseName || record.warehouse || record.warehouseName || '—' },
        { label: 'Linked GRN', value: (item) => item.sourceGrnNumber || record.sourceGrnNumber || '—' },
        {
          label: 'Stock before',
          numeric: true,
          value: (item) => (item.availableStock != null ? item.availableStock : item.systemQuantity != null ? item.systemQuantity : '—'),
        },
        {
          label: 'Qty adjusted',
          numeric: true,
          value: (item) => {
            const qty = Math.abs(Number(item.quantity ?? item.differenceQuantity ?? 0));
            const isReduction = record.type === 'Reduction' || Number(item.differenceQuantity ?? 0) < 0;
            return `${isReduction ? '-' : '+'}${qty}`;
          },
        },
        {
          label: 'Stock after',
          numeric: true,
          value: (item) => (item.after != null ? item.after : item.physicalQuantity != null ? item.physicalQuantity : '—'),
        },
        { label: 'Reason', value: (item) => item.reason || record.reason || '—' },
      ]}
    />
  );
}
