import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createServer } from 'vite';
import { Window } from 'happy-dom';

test('Product new form places Warehouse and MP% in the same one line pair', async () => {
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
    const { default: MasterWorkspace } = await server.ssrLoadModule('/src/components/MasterWorkspace.jsx');

    const form = {
      sku: '',
      name: '',
      brandId: 1,
      categoryId: 1,
      warehouseId: 1,
      unitOfMeasure: 'PCS',
      minStockLevel: '10',
      markupPercent: '25.0',
      description: '',
    };

    const warehouses = [{ id: 1, name: 'Main Warehouse' }];
    const brands = [{ id: 1, name: 'Brand A' }];
    const categories = [{ id: 1, name: 'Category A' }];

    await act(async () => {
      root.render(
        React.createElement(MasterWorkspace, {
          type: 'products',
          form,
          setForm: () => {},
          editing: null,
          saving: false,
          warehouses,
          brands,
          categories,
          onClose: () => {},
          onSave: () => {},
        })
      );
    });

    const formEl = host.querySelector('.master-workspace');
    assert.ok(formEl, 'Master workspace form rendered');

    const warehouseInput = formEl.querySelector('[name="warehouseId"]');
    const mpInput = formEl.querySelector('[name="markupPercent"]');

    assert.ok(warehouseInput, 'Warehouse input exists');
    assert.ok(mpInput, 'MP% input exists');

    const warehousePair = warehouseInput.closest('.master-workspace-pair');
    const mpPair = mpInput.closest('.master-workspace-pair');

    assert.ok(warehousePair, 'Warehouse is inside a .master-workspace-pair');
    assert.ok(mpPair, 'MP% is inside a .master-workspace-pair');
    assert.equal(
      warehousePair,
      mpPair,
      'Warehouse and MP% must be in the exact same one line .master-workspace-pair container'
    );
  } finally {
    await act(async () => root.unmount());
    await server.close();
    await window.happyDOM.close();
  }
});
