import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useState } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('AdjustmentWorkspace keeps reasons per product and remarks common below the add button', async () => {
  const window = new Window();
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import('react-dom/client');
  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);

  try {
    const { default: AdjustmentWorkspace } = await server.ssrLoadModule('/src/components/AdjustmentWorkspace.jsx');

    let currentForm = null;

    function Harness() {
      const [form, setForm] = useState({
        type: 'Reduction',
        reason: 'Stock count variance',
        remarks: 'Annual physical stock count',
        productId: '',
        quantity: '',
        items: [],
      });
      currentForm = form;
      return React.createElement(AdjustmentWorkspace, {
        form,
        onChange: setForm,
        canSeeCost: false,
        editing: null,
        busy: false,
        onSave: () => {},
        onSaveDraft: () => {},
        onClose: () => {},
      });
    }

    await act(async () => root.render(React.createElement(Harness)));

    // Reason belongs beside quantity; common remarks stay below the add button.
    const headerFields = host.querySelector('.grn-header-fields');
    assert.ok(headerFields, 'Common header fields section exists');
    assert.equal(headerFields.querySelector('[aria-label="Reason"]'), null, 'Reason is not a common header field');
    assert.ok(headerFields.querySelector('[aria-label="Remarks"]'), 'Remarks textarea is in common header fields');

    const lineFields = host.querySelector('.grn-line-fields');
    assert.ok(lineFields, 'Line fields section exists');
    assert.equal(lineFields.querySelector('[aria-label="Remarks"]'), null, 'Remarks must NOT be in line fields');
    assert.ok(lineFields.querySelector('[aria-label="Reason"]'), 'Reason shares the product line fields with quantity');

    // Remarks field should have initial value
    const remarksField = host.querySelector('[aria-label="Remarks"]');
    assert.equal(remarksField.value, 'Annual physical stock count');

    // 2. Select product 1 and add to adjustment
    const product1 = {
      productId: 101,
      productName: 'Cement 50kg',
      productCode: 'PRD-CEM',
      warehouseId: 1,
      warehouseName: 'Main Warehouse',
      availableStock: 100,
      sourceGrnNumber: 'GRN-001',
      unitCost: 1500,
    };

    await act(async () => {
      // Simulate product choice
      const searchInput = host.querySelector('#adjustment-product-search');
      searchInput.click();
    });

    // Manually stage product 1
    await act(async () => {
      const setForm = (updater) => {
        const next = typeof updater === 'function' ? updater(currentForm) : updater;
        currentForm = next;
      };
      // Stage product and quantity
      currentForm = {
        ...currentForm,
        selectedProduct: product1,
        productId: '101',
        warehouseId: '1',
        quantity: '5',
      };
      root.render(
        React.createElement(AdjustmentWorkspace, {
          form: currentForm,
          onChange: (updater) => {
            currentForm = typeof updater === 'function' ? updater(currentForm) : updater;
            root.render(
              React.createElement(AdjustmentWorkspace, {
                form: currentForm,
                onChange: (u) => { currentForm = typeof u === 'function' ? u(currentForm) : u; },
                canSeeCost: false,
                editing: null,
                busy: false,
                onSave: () => {},
                onSaveDraft: () => {},
                onClose: () => {},
              })
            );
          },
          canSeeCost: false,
          editing: null,
          busy: false,
          onSave: () => {},
          onSaveDraft: () => {},
          onClose: () => {},
        })
      );
    });

    // Click "Add to adjustment"
    const addBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Add to adjustment'));
    assert.ok(addBtn, 'Add to adjustment button found');
    await act(async () => addBtn.click());

    // Verify product 1 is in items table
    assert.equal(currentForm.items.length, 1);
    assert.equal(currentForm.items[0].productName, 'Cement 50kg');
    assert.equal(currentForm.items[0].quantity, 5);

    // CRITICAL: Remarks must NOT be cleared when product 1 is added!
    assert.equal(currentForm.remarks, 'Annual physical stock count', 'Common remarks preserved after adding product 1');

    // 3. Stage product 2 and add to adjustment
    const product2 = {
      productId: 102,
      productName: 'Sand 1 Cu.M',
      productCode: 'PRD-SND',
      warehouseId: 1,
      warehouseName: 'Main Warehouse',
      availableStock: 50,
      sourceGrnNumber: 'GRN-002',
      unitCost: 3000,
    };

    await act(async () => {
      currentForm = {
        ...currentForm,
        selectedProduct: product2,
        productId: '102',
        warehouseId: '1',
        quantity: '2',
        reason: 'Expired stock',
      };
      root.render(
        React.createElement(AdjustmentWorkspace, {
          form: currentForm,
          onChange: (updater) => {
            currentForm = typeof updater === 'function' ? updater(currentForm) : updater;
          },
          canSeeCost: false,
          editing: null,
          busy: false,
          onSave: () => {},
          onSaveDraft: () => {},
          onClose: () => {},
        })
      );
    });

    const addBtn2 = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Add to adjustment'));
    await act(async () => addBtn2.click());

    // Verify both products are in items table
    assert.equal(currentForm.items.length, 2);
    assert.equal(currentForm.items[1].productName, 'Sand 1 Cu.M');

    // CRITICAL: Remarks must NOT be cleared when product 2 is added!
    assert.equal(currentForm.remarks, 'Annual physical stock count', 'Common remarks preserved after adding product 2');

    // 4. Edit item 1: Remarks must NOT be cleared or replaced
    const editItemBtn = host.querySelector('button[aria-label="Edit item 1"]');
    assert.ok(editItemBtn, 'Edit item 1 button found');
    await act(async () => editItemBtn.click());

    assert.equal(currentForm.remarks, 'Annual physical stock count', 'Common remarks preserved when editing item 1');

    // Cancel edit: Remarks must NOT be cleared
    const cancelEditBtn = [...host.querySelectorAll('button')].find((b) => b.textContent.includes('Cancel edit'));
    assert.ok(cancelEditBtn, 'Cancel edit button found');
    await act(async () => cancelEditBtn.click());

    assert.equal(currentForm.remarks, 'Annual physical stock count', 'Common remarks preserved after cancel edit');

    assert.equal(currentForm.reason, 'Stock count variance', 'Editing restores the first product reason');

    // 5. Changing the staged reason preserves reasons of already added items.
    const nativeSelect = host.querySelector('select.modern-select-native');
    assert.ok(nativeSelect, 'Native select found');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(nativeSelect, 'Damaged stock');
      nativeSelect.dispatchEvent(new window.Event('change', { bubbles: true }));
    });

    assert.equal(currentForm.reason, 'Damaged stock', 'Adjustment reason updated to Damaged stock');
    assert.equal(currentForm.items[0].reason, 'Stock count variance', 'Item 1 keeps its reason');
    assert.equal(currentForm.items[1].reason, 'Expired stock', 'Item 2 keeps its different reason');

    // 6. Type updated remarks: Remains common for the adjustment
    await act(async () => {
      const remarksTextarea = host.querySelector('[aria-label="Remarks"]');
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(remarksTextarea, 'Damaged due to rain');
      remarksTextarea.dispatchEvent(new window.Event('input', { bubbles: true }));
    });

    assert.equal(currentForm.remarks, 'Damaged due to rain', 'Common remarks updated');

  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
    for (const key of ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT']) delete globalThis[key];
  }
});
