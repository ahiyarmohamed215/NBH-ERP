import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useState } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('Quotation, Sales Return, and POS product deletions confirm with item details and require no reason', async () => {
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
    const { usePurchaseItemRemoval, RemovalDialog } = await server.ssrLoadModule('/src/hooks/usePurchaseItemRemoval.jsx');

    // 1. Verify RemovalDialog renders product info and NO reason input when requireReason=false
    let confirmedReason = null;
    let closed = false;
    const testItem = {
      productId: 42,
      productSku: 'SKU-BOLT-100',
      productName: 'Heavy Duty Steel Bolt',
    };

    await act(async () => {
      root.render(
        React.createElement(RemovalDialog, {
          item: testItem,
          title: 'Remove product from quotation?',
          description: 'Are you sure you want to remove this product from the quotation table?',
          confirmLabel: 'Remove product',
          onClose: () => { closed = true; },
          onConfirm: (r) => { confirmedReason = r; },
        })
      );
    });

    const dialog = document.querySelector('[role="alertdialog"]');
    assert.ok(dialog, 'RemovalDialog should be mounted');
    assert.match(dialog.querySelector('h2').textContent, /Remove product from quotation\?/);
    assert.match(dialog.querySelector('p').textContent, /Are you sure you want to remove this product/);

    // Verify product SKU and name are clearly shown so no accidental deletion
    const productBox = dialog.querySelector('.purchase-remove-product');
    assert.ok(productBox, 'Product details box should be present');
    assert.match(productBox.querySelector('small').textContent, /SKU-BOLT-100/);
    assert.match(productBox.querySelector('strong').textContent, /Heavy Duty Steel Bolt/);

    // Verify NO deletion reason field is rendered
    const reasonInput = dialog.querySelector('textarea, [aria-label="Deletion reason"]');
    assert.equal(reasonInput, null, 'No deletion reason field should be rendered');

    // Clicking confirm button removes without needing reason
    const confirmBtn = dialog.querySelector('.purchase-remove-confirm');
    assert.ok(confirmBtn, 'Confirm button must exist');
    assert.equal(confirmBtn.textContent, 'Remove product');

    await act(async () => {
      confirmBtn.click();
    });
    assert.equal(confirmedReason, '', 'onConfirm should be called without requiring a reason');

    // 2. Verify usePurchaseItemRemoval hook behavior
    const HookHarness = () => {
      const [items, setItems] = useState([
        { productId: 1, productSku: 'SKU-001', productName: 'Item One' },
        { productId: 2, productSku: 'SKU-002', productName: 'Item Two' },
      ]);
      const { requestRemove, removalDialog } = usePurchaseItemRemoval({
        items,
        requireReason: false,
        title: 'Remove return product?',
        description: 'Are you sure you want to remove this product from the return table?',
        confirmLabel: 'Remove product',
        onRemove: (idx) => setItems((prev) => prev.filter((_, i) => i !== idx)),
      });

      return React.createElement('div', null, [
        React.createElement('ul', { key: 'list' },
          items.map((it, idx) =>
            React.createElement('li', { key: it.productId }, [
              React.createElement('span', { key: 'name' }, it.productName),
              React.createElement('button', {
                key: 'del',
                'data-testid': `delete-${idx}`,
                onClick: () => requestRemove(idx),
              }, 'Delete'),
            ])
          )
        ),
        removalDialog,
      ]);
    };

    await act(async () => {
      root.render(React.createElement(HookHarness));
    });

    assert.equal(host.querySelectorAll('li').length, 2);

    // Click delete on first item
    await act(async () => {
      host.querySelector('[data-testid="delete-0"]').click();
    });

    const activeDialog = document.querySelector('[role="alertdialog"]');
    assert.ok(activeDialog, 'Confirmation dialog should open on delete click');
    assert.match(activeDialog.querySelector('.purchase-remove-product small').textContent, /SKU-001/);
    assert.match(activeDialog.querySelector('.purchase-remove-product strong').textContent, /Item One/);
    assert.equal(activeDialog.querySelector('textarea'), null, 'No reason textarea in popup');

    // Confirm removal
    await act(async () => {
      activeDialog.querySelector('.purchase-remove-confirm').click();
    });

    // Verify item is removed and remaining item is SKU-002
    assert.equal(host.querySelectorAll('li').length, 1);
    assert.match(host.querySelector('li').textContent, /Item Two/);
    assert.equal(document.querySelector('[role="alertdialog"]'), null, 'Dialog closes after confirm');

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const name of ['window', 'document', 'localStorage', 'IS_REACT_ACT_ENVIRONMENT']) {
      delete globalThis[name];
    }
  }
});
