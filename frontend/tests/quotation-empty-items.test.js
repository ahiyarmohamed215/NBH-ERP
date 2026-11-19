import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('quotation details popup displays standard table empty state matching quotation page table when no items', async () => {
  const window = new Window();
  Object.assign(globalThis, {
    window,
    document: window.document,
    localStorage: window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);

  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });

  try {
    const { default: QuotationDetailsModal } = await server.ssrLoadModule('/src/components/QuotationDetailsModal.jsx');

    const quotationWithoutItems = {
      id: 99,
      quotationNumber: 'QT-2026-0099',
      status: 'DRAFT',
      customerName: 'Sample Customer',
      date: '2026-11-06',
      validUntil: '2026-11-20',
      totalAmount: 0,
      items: [],
    };

    let closed = false;
    await act(async () => {
      root.render(
        React.createElement(QuotationDetailsModal, {
          quotation: quotationWithoutItems,
          onClose: () => { closed = true; },
          canManage: true,
        })
      );
    });

    // 1. Verify modal table is rendered with sales-table-is-empty class
    const table = host.querySelector('.purchase-inspection-table table');
    assert.ok(table, 'Quotation inspection table must be rendered');
    assert.ok(table.classList.contains('sales-table-is-empty'), 'Table must have sales-table-is-empty class');

    // 2. Verify standard SalesTableEmptyState is rendered matching quotation page table
    const emptyContainer = host.querySelector('.sales-table-empty');
    assert.ok(emptyContainer, '.sales-table-empty container must be present');

    const emptySymbol = host.querySelector('.sales-table-empty-symbol');
    assert.ok(emptySymbol, '.sales-table-empty-symbol icon box must be present');

    // 3. Verify title and description
    const title = host.querySelector('.sales-table-empty strong');
    assert.ok(title, 'Empty state strong title must be present');
    assert.equal(title.textContent, 'No Items in this Quotation');

    const desc = host.querySelector('.sales-table-empty p');
    assert.ok(desc, 'Empty state description paragraph must be present');
    assert.match(desc.textContent, /no product line items/i);

    // 4. Verify no add button or extra badges in the empty state
    const actionBtn = host.querySelector('.quotation-empty-action-btn, .sales-table-empty button');
    assert.equal(actionBtn, null, 'No add button in popup view empty state table');

    const badge = host.querySelector('.quotation-empty-badge, .sales-table-empty-badge-wrap');
    assert.equal(badge, null, 'No badge in popup view empty state table');

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) {
      delete globalThis[key];
    }
  }
});
