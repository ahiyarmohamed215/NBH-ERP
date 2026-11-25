import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

test('AdjustmentTable shows edit and print actions without a cancel icon and retains cancellation in details', async () => {
  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });

  try {
    const { default: AdjustmentTable } = await server.ssrLoadModule('/src/components/AdjustmentTable.jsx');
    const { default: AdjustmentDetailsModal } = await server.ssrLoadModule('/src/components/AdjustmentDetailsModal.jsx');
    const { default: PurchasingStatusDialog } = await server.ssrLoadModule('/src/components/PurchasingStatusDialog.jsx');
    const { default: AdjustmentWorkspace } = await server.ssrLoadModule('/src/components/AdjustmentWorkspace.jsx');

    const activeRecord = {
      id: 1,
      recordNo: 'ADJ-2026-000001',
      status: 'PROCESSED',
      type: 'Addition',
      quantity: 5,
      items: [{ id: 101, productId: 1, productCode: 'PRD-01', productName: 'Cement', differenceQuantity: 5, quantity: 5, reason: 'Line discrepancy' }],
      date: '2026-11-21',
      reason: 'Inventory audit',
    };

    const cancelledRecord = {
      id: 2,
      recordNo: 'ADJ-2026-000002',
      status: 'CANCELLED',
      type: 'Reduction',
      quantity: -3,
      items: [{ id: 102, productId: 2, productCode: 'PRD-02', productName: 'Sand', differenceQuantity: -3, quantity: 3, reason: 'Damaged item' }],
      date: '2026-11-21',
      reason: 'Damaged bags',
      cancelReason: 'Entered duplicate entry',
    };

    const htmlActive = renderToStaticMarkup(
      React.createElement(AdjustmentTable, {
        rows: [activeRecord],
        canEdit: true,
        onEdit: () => {},
        onCancel: () => {},
        onView: () => {},
        totalCount: 1,
      })
    );

    // Active adjustment exposes edit and print in the action column.
    assert.match(htmlActive, /title="Edit Adjustment"/);
    assert.doesNotMatch(htmlActive, /title="Cancel Adjustment"/);
    assert.match(htmlActive, /title="Print Adjustment"/);

    const htmlCancelled = renderToStaticMarkup(
      React.createElement(AdjustmentTable, {
        rows: [cancelledRecord],
        canEdit: true,
        onEdit: () => {},
        onCancel: () => {},
        onView: () => {},
        totalCount: 1,
      })
    );

    // Cancelled adjustment must NOT have Edit or Cancel buttons
    assert.doesNotMatch(htmlCancelled, /title="Edit Adjustment"/);
    assert.doesNotMatch(htmlCancelled, /title="Cancel Adjustment"/);
    assert.match(htmlCancelled, /title="Print Adjustment"/);

    // 2. Test AdjustmentDetailsModal
    const htmlModalActive = renderToStaticMarkup(
      React.createElement(AdjustmentDetailsModal, {
        record: activeRecord,
        canManage: true,
        onEdit: () => {},
        onCancel: () => {},
        onClose: () => {},
      })
    );

    assert.doesNotMatch(htmlModalActive, /Quantity adjusted|Source document/);
    assert.match(htmlModalActive, /Linked GRN/);
    assert.match(htmlModalActive, /Qty adjusted/);
    assert.match(htmlModalActive, /Edit Adjustment/);
    assert.match(htmlModalActive, /Cancel adjustment/);

    // Verify Record number, Warehouse, and Reason are removed from the details card
    // (Notice: details card has <dt> labels)
    assert.doesNotMatch(htmlModalActive, /<dt>[^<]*Record number/i);
    assert.doesNotMatch(htmlModalActive, /<dt>[^<]*Warehouse<\/dt>/i);
    assert.doesNotMatch(htmlModalActive, /<dt>[^<]*Reason<\/dt>/i);

    // Product name and code must be in ONE column
    assert.match(htmlModalActive, /<th[^>]*>Product<\/th>/);
    assert.doesNotMatch(htmlModalActive, /<th[^>]*>Product code<\/th>/);
    assert.doesNotMatch(htmlModalActive, /<th[^>]*>Product name<\/th>/);
    assert.match(htmlModalActive, /Cement/);
    assert.match(htmlModalActive, /PRD-01/);

    const htmlModalCancelled = renderToStaticMarkup(
      React.createElement(AdjustmentDetailsModal, {
        record: cancelledRecord,
        canManage: true,
        onEdit: () => {},
        onCancel: () => {},
        onClose: () => {},
      })
    );

    assert.doesNotMatch(htmlModalCancelled, /Edit Adjustment/);
    assert.doesNotMatch(htmlModalCancelled, /Cancel adjustment/);
    assert.match(htmlModalCancelled, /Cancellation reason/);
    assert.match(htmlModalCancelled, /Entered duplicate entry/);

    // 3. Test PurchasingStatusDialog with stock check preview
    const stockPreview = React.createElement('div', { className: 'adjustment-cancel-stock-card' }, [
      React.createElement('div', { key: 1 }, 'Warehouse Stock Impact · Main Warehouse'),
      React.createElement('div', { key: 2 }, 'Cannot cancel addition: Available stock is insufficient'),
      React.createElement('div', { key: 3 }, 'PRD-01 Cement'),
      React.createElement('div', { key: 4 }, 'Current available: 2'),
      React.createElement('div', { key: 5 }, '-5 to deduct (short by 3)'),
    ]);

    const htmlBlocked = renderToStaticMarkup(
      React.createElement(
        PurchasingStatusDialog,
        {
          title: 'Cancel Stock Adjustment',
          confirmLabel: 'Confirm Cancellation',
          pending: { type: 'Adjustment', number: 'ADJ-2026-000001', current: 'PROCESSED', target: 'CANCELLED' },
          reason: 'Test reason',
          onReasonChange: () => {},
          disableConfirm: true,
          onClose: () => {},
          onConfirm: () => {},
        },
        stockPreview
      )
    );

    assert.match(htmlBlocked, /Cancel Stock Adjustment/);
    assert.match(htmlBlocked, /Warehouse Stock Impact/);
    assert.match(htmlBlocked, /Cannot cancel addition: Available stock is insufficient/);
    assert.match(htmlBlocked, /PRD-01 Cement/);
    assert.match(htmlBlocked, /Current available: 2/);
    assert.match(htmlBlocked, /-5 to deduct \(short by 3\)/);
    assert.match(htmlBlocked, /disabled=""/);

    // 4. Test AdjustmentWorkspace: Available column is removed from the table
    const htmlWorkspace = renderToStaticMarkup(
      React.createElement(AdjustmentWorkspace, {
        form: {
          type: 'Addition',
          items: [{ productId: '1', productName: 'Cement', productCode: 'PRD-01', warehouseName: 'Central', quantity: 5, reason: 'Found' }],
        },
        onChange: () => {},
        onClose: () => {},
        onSave: () => {},
      })
    );

    // Table header must have Product, Warehouse, Linked GRN, Adjust Qty, Reason, Actions
    // and must NOT have Available
    assert.match(htmlWorkspace, /<th[^>]*>Product<\/th>/);
    assert.match(htmlWorkspace, /<th[^>]*>Adjust Qty<\/th>/);
    assert.doesNotMatch(htmlWorkspace, /<th[^>]*>Available<\/th>/);
  } finally {
    await server.close();
  }
});
